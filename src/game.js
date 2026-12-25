// Core game: renderer, post-processing, player controller, combat, objectives, waves.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { World } from './world.js';
import { FX } from './fx.js';
import { WeaponSystem } from './weapons.js';
import { Soldier, Tank, Plane } from './entities.js';
import { clamp, lerp, damp, TAU, fmtTime } from './rng.js';
import { t } from './i18n.js';
import { installGamePlay } from './game-play.js';
import { installGameCombat } from './game-combat.js';

const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uVignette: { value: 0.55 },
    uGrain: { value: 0.035 },
    uSat: { value: 1.04 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uVignette;
    uniform float uGrain;
    uniform float uSat;
    varying vec2 vUv;
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      float l = dot(c.rgb, vec3(0.299, 0.587, 0.114));
      c.rgb = mix(vec3(l), c.rgb, uSat);
      c.rgb = (c.rgb - 0.5) * 1.07 + 0.5;
      // warm highlights, cool shadows
      c.rgb += vec3(0.012, 0.006, -0.008) * smoothstep(0.4, 1.0, l);
      float d = distance(vUv, vec2(0.5));
      float v = smoothstep(0.95, 0.38, d);
      c.rgb *= mix(1.0, v, uVignette);
      float g = fract(sin(dot(vUv * vec2(1234.0, 5678.0) + uTime, vec2(12.9898, 78.233))) * 43758.5453);
      c.rgb += (g - 0.5) * uGrain;
      gl_FragColor = vec4(c.rgb, c.a);
    }
  `,
};

function raySphere(o, d, c, r) {
  const ox = o.x - c.x, oy = o.y - c.y, oz = o.z - c.z;
  const b = ox * d.x + oy * d.y + oz * d.z;
  const c2 = ox * ox + oy * oy + oz * oz - r * r;
  const disc = b * b - c2;
  if (disc < 0) return -1;
  const sq = Math.sqrt(disc);
  const t1 = -b - sq;
  if (t1 > 0.02) return t1;
  const t2 = -b + sq;
  return t2 > 0.02 ? 0.02 : -1;
}

function yawTo(dx, dz) {
  return Math.atan2(-dx, -dz);
}

const ROLES = ['rifle', 'rifle', 'rifle', 'smg', 'smg', 'mg', 'officer'];

export class Game {
  constructor({ canvas, input, audio, settings, isMobile }) {
    this.canvas = canvas;
    this.input = input;
    this.audio = audio;
    this.settings = settings;
    this.isMobile = isMobile;
    this.state = 'boot';
    this.time = 0;
    this._last = 0;
    this.previewT = 0;
    this.enemies = [];
    this.allies = [];
    this.tanks = [];
    this.planes = [];
    this.grenades = [];
    this.rockets = [];
    this.shells = [];
    this.bombs = [];
    this.objectives = [];
    this.objIndex = 0;
    this.stats = { kills: 0, headshots: 0, shots: 0, hits: 0, tanks: 0, score: 0, time: 0 };
    this.shakeAmt = 0;
    this.recoilPitch = 0;
    this.recoilYaw = 0;
    this.grenadeCd = 0;
    this._uid = 0;
    this._fpsT = 0;
    this.fps = 60;
    this.ui = null;
    this.world = null;
    this.fx = null;
    this.weapons = null;
    this.mission = null;

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', stencil: false });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(75, 1, 0.06, 950);
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera);

    this.baseFov = settings.fov || 75;
    this.targetFov = this.baseFov;
    this.quality = this.resolveQuality(settings);

    this.player = this._makePlayer(0, 110);
    this._tmpA = new THREE.Vector3();
    this._tmpB = new THREE.Vector3();
    this._tmpC = new THREE.Vector3();

    this._bindWindow();

    this.input.onLockLost = () => {
      if (this.state === 'playing' && !this.input.touchMode && this.ui && this.ui.openPause) {
        this.ui.openPause();
      }
    };
    this.input.onFirstGesture = () => {
      this.audio.init();
      this.audio.resume();
    };

    this.applyQuality();
    this.onResize();
    // start render loop
    this._loop = this._loop.bind(this);
    requestAnimationFrame(this._loop);
  }

  // ------------------------------------------------------------ quality / resize
  resolveQuality(settings) {
    const mobile = this.isMobile;
    let preset = settings.quality;
    if (preset === 'auto') {
      if (mobile) preset = 'medium';
      else preset = (navigator.hardwareConcurrency || 4) >= 8 ? 'high' : 'medium';
    }
    const table = {
      low: { name: 'low', pixelRatio: mobile ? 1 : 1.1, renderScale: 0.8, shadows: true, shadowSize: 1024, bloom: false, bloomStrength: 0, grass: 1100, grassScale: 1.1, trees: 0.65, density: 0.5, particleMul: 0.55, fogMul: 1.2 },
      medium: { name: 'medium', pixelRatio: mobile ? 1.3 : 1.4, renderScale: 0.92, shadows: true, shadowSize: 1024, bloom: true, bloomStrength: 0.26, grass: mobile ? 1900 : 3200, grassScale: 1.15, trees: 0.85, density: 0.8, particleMul: 0.8, fogMul: 1.0 },
      high: { name: 'high', pixelRatio: 1.65, renderScale: 1, shadows: true, shadowSize: 2048, bloom: true, bloomStrength: 0.34, grass: 4800, grassScale: 1.18, trees: 1, density: 1, particleMul: 1, fogMul: 1.0 },
      ultra: { name: 'ultra', pixelRatio: 2, renderScale: 1, shadows: true, shadowSize: 2048, bloom: true, bloomStrength: 0.42, grass: 7600, grassScale: 1.22, trees: 1.25, density: 1.25, particleMul: 1.2, fogMul: 0.85 },
    };
    const q = { ...(table[preset] || table.medium) };
    q.shadows = q.shadows && settings.shadows !== false;
    q.bloom = q.bloom && settings.bloom !== false;
    q.density *= settings.particles ?? 1;
    q.pixelRatio = Math.max(0.5, q.pixelRatio * (settings.renderScale ?? 1));
    return q;
  }

  applyQuality() {
    this.quality = this.resolveQuality(this.settings);
    const pr = Math.min(window.devicePixelRatio || 1, this.quality.pixelRatio);
    this.renderer.setPixelRatio(pr);
    this.renderer.shadowMap.enabled = !!this.quality.shadows;
    this.setupPost();
    if (this.world) {
      this.world.quality = this.quality;
      this.world.sun.castShadow = !!this.quality.shadows;
      if (this.world.sun.shadow.map) {
        this.world.sun.shadow.map.dispose();
        this.world.sun.shadow.map = null;
      }
      this.world.sun.shadow.mapSize.set(this.quality.shadowSize, this.quality.shadowSize);
    }
    this.onResize();
  }

  setupPost() {
    if (this.composer) {
      try { this.composer.dispose(); } catch {}
      this.composer = null;
    }
    if (!this.quality.bloom) return;
    const w = Math.max(2, window.innerWidth);
    const h = Math.max(2, window.innerHeight);
    const composer = new EffectComposer(this.renderer);
    composer.setPixelRatio(this.renderer.getPixelRatio());
    composer.setSize(w, h);
    composer.addPass(new RenderPass(this.scene, this.camera));
    const bloom = new UnrealBloomPass(new THREE.Vector2(w, h), this.quality.bloomStrength, 0.62, 0.82);
    composer.addPass(bloom);
    const grade = new ShaderPass(GradeShader);
    composer.addPass(grade);
    composer.addPass(new OutputPass());
    this.composer = composer;
    this.bloomPass = bloom;
    this.gradePass = grade;
  }

  onResize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
    if (this.composer) {
      this.composer.setPixelRatio(this.renderer.getPixelRatio());
      this.composer.setSize(w, h);
    }
  }

  _bindWindow() {
    window.addEventListener('resize', () => this.onResize());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.state === 'playing' && this.ui && this.ui.openPause) this.ui.openPause();
    });
  }

  setSettings(settings) {
    this.settings = settings;
    this.baseFov = settings.fov || 75;
    const key = [settings.quality, settings.renderScale, settings.shadows, settings.bloom, settings.particles].join('|');
    if (key !== this._qKey) {
      this._qKey = key;
      this.applyQuality();
    }
    this.audio.setVolumes({ master: settings.master, sfx: settings.sfx, music: settings.music });
  }

  // ------------------------------------------------------------ player object
  _makePlayer(px, pz) {
    return {
      isPlayer: true,
      alive: true,
      pos: new THREE.Vector3(px, 0, pz),
      vel: new THREE.Vector3(),
      yaw: 0,
      pitch: 0,
      crouching: false,
      crouchT: 0,
      sprinting: false,
      onGround: true,
      health: 100,
      maxHealth: 100,
      stamina: 1,
      horizontalSpeed: 0,
      stepAcc: 0,
      bobT: 0,
      bobAmt: 0,
      lastDamageTime: -99,
      lastDamageFrom: null,
      deathT: 0,
    };
  }

  // ------------------------------------------------------------ stage loading
  disposeStage() {
    this._disposing = true;
    if (this.weapons) {
      this.weapons.dispose();
      this.weapons = null;
    }
    for (const s of [...this.enemies, ...this.allies]) {
      try { s.dispose(); } catch {}
    }
    this.enemies = [];
    this.allies = [];
    for (const tk of this.tanks) {
      try { tk.dispose(); } catch {}
    }
    this.tanks = [];
    for (const p of this.planes) {
      try { if (p.alive) p.remove(); } catch {}
    }
    this.planes = [];
    const removeList = (arr) => {
      for (const o of arr) {
        if (o.mesh && o.mesh.parent) o.mesh.parent.remove(o.mesh);
      }
      arr.length = 0;
    };
    removeList(this.grenades);
    removeList(this.rockets);
    removeList(this.shells);
    removeList(this.bombs);
    this.audio.stopAllLoops();
    if (this.fx) {
      this.fx.dispose();
      this.fx = null;
    }
    if (this.world) {
      this.world.dispose();
      this.world = null;
    }
    this.objectives = [];
    this.objIndex = 0;
    this._disposing = false;
    this.scene.fog = null;
  }

  loadStage(mission, { preview = false } = {}) {
    this.audio.init();
    this.disposeStage();
    this.mission = mission;
    this.preview = preview;
    this.difficulty = mission.difficulty || 1;
    this.time = 0;
    this.previewT = 0;
    this.stats = { kills: 0, headshots: 0, shots: 0, hits: 0, tanks: 0, score: 0, time: 0 };
    this.shakeAmt = 0;
    this.recoilPitch = 0;
    this.recoilYaw = 0;
    this.grenadeCd = 0;
    this.baseFov = this.settings.fov || 75;
    this.targetFov = this.baseFov;
    this.camera.fov = this.baseFov;
    this.camera.updateProjectionMatrix();

    this.world = new World(this.scene, mission, { ...this.quality, density: Math.max(0.3, this.quality.density) });
    this.world.onLightning = (delay) => this.audio.thunder(delay);
    this.fx = new FX(this.scene, this.quality.particleMul || 1);

    const start = mission.playerStart || [0, 110];
    const p = this._makePlayer(start[0], start[1]);
    p.pos.y = this.world.heightAt(start[0], start[1]);
    const firstObj = (mission.objectives || []).find((o) => o.pos);
    if (firstObj) p.yaw = yawTo(firstObj.pos[0] - start[0], firstObj.pos[1] - start[1]);
    this.player = p;
    this.camera.position.set(p.pos.x, p.pos.y + 1.68, p.pos.z);
    this.camera.rotation.set(0, p.yaw, 0);

    this.objectives = (mission.objectives || []).map((o) => ({
      ...o,
      progress: 0,
      captured: false,
      timer: o.duration || 0,
      kills: 0,
      destroyedIds: [],
      _shown: false,
    }));
    this.objIndex = 0;
    this.planeTimers = (mission.planes || []).map((pl) => ({ ...pl, next: pl.first ?? 40 }));

    if (!preview) {
      this.weapons = new WeaponSystem(this);
      this.weapons.initMission(mission.loadout, { ...(mission.reserve || {}) });
      this.audio.setAmbience(mission.weather && mission.weather[0] ? mission.weather[0].type : 'clear', mission.biome);
      this._spawnInitial();
      this.refreshObjectives();
    } else {
      this.weapons = null;
      this.audio.setMenuAmbience();
    }
    this.audio.setListener(this.camera.position, p.yaw);
  }

  startPreview(mission) {
    this.loadStage(mission, { preview: true });
    this.state = 'menu';
    this.input.setEnabled(false);
    this.input.setTouchMode(false);
    this.input.exitLock();
  }

  startMission(mission) {
    this.loadStage(mission, { preview: false });
    this.state = 'playing';
    this.input.setEnabled(true);
    this.input.clearEdges();
    this.audio.init();
    this.audio.resume();
    if (this.ui && this.ui.onMissionStart) this.ui.onMissionStart(mission);
    if (!this.input.touchMode) {
      setTimeout(() => {
        if (this.state === 'playing') this.input.requestLock();
      }, 80);
    }
  }

  pauseGame() {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    this.input.setEnabled(false);
    this.input.exitLock();
  }

  resumeGame() {
    if (this.state !== 'paused') return;
    this.state = 'playing';
    this.input.setEnabled(true);
    this.input.clearEdges();
    this.audio.resume();
    if (!this.input.touchMode) this.input.requestLock();
  }

  restartMission() {
    if (!this.mission) return;
    this.startMission(this.mission);
  }

  // ------------------------------------------------------------ spawning
  _rand(a, b) {
    return a + Math.random() * (b - a);
  }

  _freeSpotNear(x, z, minDist = 1.1, tries = 12) {
    for (let i = 0; i < tries; i++) {
      const px = clamp(x + (i === 0 ? 0 : this._rand(-6, 6)), -176, 176);
      const pz = clamp(z + (i === 0 ? 0 : this._rand(-6, 6)), -176, 176);
      if (this.world._spotFree(px, pz, minDist)) return [px, pz];
    }
    return [clamp(x, -176, 176), clamp(z, -176, 176)];
  }

  spawnSoldier(team, x, z, opts = {}) {
    const role = opts.role || ROLES[Math.floor(Math.random() * ROLES.length)];
    const [fx, fz] = this._freeSpotNear(x, z, 0.9);
    const s = new Soldier(this, {
      team,
      role,
      x: fx,
      z: fz,
      yaw: opts.yaw ?? this._rand(0, TAU),
      name: opts.name || (team === 'soviet' ? 'Red Army' : 'Kamerad'),
      hpMult: opts.hpMult ?? (team === 'soviet' ? 0.92 + this.difficulty * 0.22 : 1.15),
    });
    if (team === 'soviet') {
      this.enemies.push(s);
      if (opts.alert) {
        s.alerted = true;
        s.targetCheck = 0;
        s.lastKnown.copy(opts.lastKnown || this.player.pos);
      }
    } else {
      this.allies.push(s);
    }
    return s;
  }

  _spawnInitial() {
    const m = this.mission;
    const start = this.player.pos;
    // garrison at each capture / hold objective
    const captureObjs = this.objectives.filter((o) => (o.type === 'capture' || o.type === 'hold') && o.pos);
    let spawned = 0;
    for (const o of captureObjs) {
      const n = Math.min(8, 5 + Math.floor(this.difficulty * 2));
      for (let i = 0; i < n; i++) {
        const a = this._rand(0, TAU);
        const r = this._rand(2, (o.radius || 13) * 0.85);
        this.spawnSoldier('soviet', o.pos[0] + Math.cos(a) * r, o.pos[1] + Math.sin(a) * r, { alert: false });
        spawned++;
      }
    }
    // roamers
    const roamerTarget = Math.max(6, Math.round(m.enemyCount * 0.4));
    let guard = 0;
    while (spawned < m.enemyCount && guard++ < 300) {
      const a = this._rand(0, TAU);
      const r = this._rand(25, 150);
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      if (Math.hypot(x - start.x, z - start.z) < 42) continue;
      this.spawnSoldier('soviet', x, z, { alert: false });
      spawned++;
    }
    // objective tanks
    for (const o of this.objectives) {
      if (o.type === 'destroy') this._spawnObjectiveTanks(o);
    }
    // allies around the player
    const allyCount = m.allies ?? 6;
    for (let i = 0; i < allyCount; i++) {
      const a = (i / allyCount) * TAU;
      const ax = start.x + Math.cos(a) * this._rand(5, 10);
      const az = start.z + Math.sin(a) * this._rand(5, 10) + 2;
      this.spawnSoldier('axis', ax, az, { role: i === 0 ? 'mg' : i % 3 === 0 ? 'smg' : 'rifle', yaw: this.player.yaw });
    }
  }

  _spawnObjectiveTanks(o) {
    if (o._tanksSpawned) return;
    o._tanksSpawned = true;
    for (const pos of o.tanks || []) {
      const tank = new Tank(this, {
        team: 'soviet',
        x: pos[0],
        z: pos[1],
        hp: 500 * (0.9 + this.difficulty * 0.2),
      });
      tank.uid = ++this._uid;
      tank.objId = o.id;
      this.tanks.push(tank);
    }
  }

  spawnWave(obj, n) {
    const cx = obj.pos[0], cz = obj.pos[1];
    for (let i = 0; i < n; i++) {
      if (this.enemies.length >= 44) break;
      const a = this._rand(0, TAU);
      const r = this._rand(58, 86);
      let x = cx + Math.cos(a) * r;
      let z = cz + Math.sin(a) * r;
      // keep waves within map bounds
      x = clamp(x, -172, 172);
      z = clamp(z, -172, 172);
      if (Math.hypot(x - this.player.pos.x, z - this.player.pos.z) < 22) {
        x = clamp(cx - Math.cos(a) * r, -172, 172);
        z = clamp(cz - Math.sin(a) * r, -172, 172);
      }
      this.spawnSoldier('soviet', x, z, { alert: true, lastKnown: this.player.pos, role: Math.random() < 0.2 ? 'smg' : Math.random() < 0.1 ? 'mg' : 'rifle' });
    }
  }

  spawnAttackingTank(obj) {
    const cx = obj.pos[0], cz = obj.pos[1];
    const a = this._rand(0, TAU);
    const r = this._rand(105, 130);
    const x = clamp(cx + Math.cos(a) * r, -165, 165);
    const z = clamp(cz + Math.sin(a) * r, -165, 165);
    const tank = new Tank(this, { team: 'soviet', x, z, waypoints: [[cx, cz]], hp: 520 * (0.9 + this.difficulty * 0.2) });
    tank.uid = ++this._uid;
    tank.objId = null;
    this.tanks.push(tank);
    this.alertEnemies({ x, z, y: 0 }, 0, false);
  }

  // ------------------------------------------------------------ objectives
  refreshObjectives() {
    const cur = this.objectives[this.objIndex];
    if (!cur) return;
    if (this.world) {
      const ringColor = cur.type === 'hold' ? 0xe6b84c : 0xd8b04a;
      this.world.showRing(cur.pos ? cur.id : null, ringColor);
    }
    if (cur.type === 'destroy') this._spawnObjectiveTanks(cur);
    cur._waveN = 0;
    cur._tanksSpawnedWave = 0;
    cur._holdElapsed = 0;
    this.waveTimer = 2.2;
    if (this.ui && this.ui.onObjectiveChanged) this.ui.onObjectiveChanged(cur);
  }

  completeObjective(cur) {
    if (cur.done) return;
    cur.done = true;
    if (this.ui && this.ui.onObjectiveComplete) this.ui.onObjectiveComplete(cur);
    this.objIndex++;
    if (this.objIndex >= this.objectives.length) {
      this.stats.score += 500;
      this.endMission('victory');
      return;
    }
    // resupply between objectives
    if (this.player.alive) {
      this.player.health = Math.min(this.player.maxHealth, this.player.health + 35);
      if (this.weapons) this.weapons.addReserve(0.5);
      this.audio.radio();
      if (this.ui && this.ui.notify) this.ui.notify(t('msg_ammo'), 'good');
    }
    this.refreshObjectives();
  }

  endMission(type) {
    if (this.state !== 'playing') return;
    this.state = type;
    this.input.setEnabled(false);
    this.input.exitLock();
    this.audio.stopMusicCombat && this.audio.stopMusicCombat();
    const acc = this.stats.shots ? this.stats.hits / this.stats.shots : 0;
    const par = 200 + this.objectives.length * 80;
    let stars = 0;
    if (type === 'victory') {
      stars = 1;
      if (this.stats.time <= par) stars++;
      if (this.player.health >= 50) stars++;
      this.stats.score += Math.round(acc * 400 + Math.max(0, 600 - this.stats.time));
    }
    const report = { ...this.stats, accuracy: acc, stars, type, mission: this.mission };
    if (this.ui && this.ui.onMissionEnd) this.ui.onMissionEnd(type, report, this);
  }

  // ------------------------------------------------------------ update loop
  _loop(now) {
    requestAnimationFrame(this._loop);
    const dt = Math.min(0.05, Math.max(0.0005, (now - this._last) / 1000 || 0.016));
    this._last = now;
    this.fpsAcc = (this.fpsAcc || 0) + dt;
    this.fpsN = (this.fpsN || 0) + 1;
    if (this.fpsAcc > 0.5) {
      this.fps = Math.round(this.fpsN / this.fpsAcc);
      this.fpsAcc = 0;
      this.fpsN = 0;
    }
    try {
      this.update(dt);
    } catch (e) {
      console.error('update error', e);
    }
    this.render(dt);
  }

  render(dt) {
    if (!this.world) {
      this.renderer.setClearColor(0x0a0c08, 1);
      this.renderer.clear();
      return;
    }
    if (this.gradePass) {
      this.gradePass.uniforms.uTime.value = this.time;
    }
    if (this.composer) this.composer.render(dt);
    else this.renderer.render(this.scene, this.camera);
  }

  update(dt) {
    if (this.state === 'playing') this._updatePlaying(dt);
    else if (this.state === 'menu' || this.state === 'preview') this._updatePreview(dt);
    else if ((this.state === 'victory' || this.state === 'defeat') && this.world) {
      this.time += dt;
      this.world.update(dt, this.camera);
      if (this.fx) this.fx.update(dt, this.camera, this.canvas.height);
    }
  }

  // ------------------------------------------------------------ combat helpers
}

installGamePlay(Game);
installGameCombat(Game);
