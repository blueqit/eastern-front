// Weapons: definitions, procedural first-person view models and the weapon system
// (firing, ADS, recoil, bolting, reloading, switching).
import * as THREE from 'three';
import { metalTexture, woodTexture, woodDark } from './textures.js';
import { clamp, lerp, damp, easeInOut } from './rng.js';

export const WEAPON_DEFS = {
  kar98k: {
    id: 'kar98k', nameKey: 'w_kar98k', slot: 1, cls: 'rifle',
    dmg: 88, headMult: 2.4, rpm: 44, auto: false, bolt: 0.95, fireDelay: 1.32, mag: 5, reload: 2.9, reserve: 60,
    spreadHip: 0.014, spreadAds: 0.0011, spreadMove: 0.016, heatPer: 0.004, heatMax: 0.02, recoil: 3.2, kick: 0.85, adsZoom: 2.4, range: 420,
    sound: 'rifle', muzzleScale: 1.15, hasBolt: true, hasMag: false,
    hip: [0.215, -0.235, -0.28], ads: [0.0, -0.088, -0.1], hipRot: [0.02, 0.05, 0.02], adsRot: [0, 0, 0],
  },
  mp40: {
    id: 'mp40', nameKey: 'w_mp40', slot: 2, cls: 'smg',
    dmg: 27, headMult: 2.0, rpm: 520, auto: true, bolt: 0, fireDelay: 0, mag: 32, reload: 2.35, reserve: 160,
    spreadHip: 0.032, spreadAds: 0.012, spreadMove: 0.012, heatPer: 0.0016, heatMax: 0.022, recoil: 0.85, kick: 0.32, adsZoom: 1.35, range: 180,
    sound: 'smg', muzzleScale: 0.8, hasBolt: false, hasMag: true,
    hip: [0.2, -0.205, -0.26], ads: [0.0, -0.062, -0.1], hipRot: [0.02, 0.06, 0.02], adsRot: [0, 0, 0],
  },
  stg44: {
    id: 'stg44', nameKey: 'w_stg44', slot: 2, cls: 'smg',
    dmg: 36, headMult: 2.1, rpm: 560, auto: true, bolt: 0, fireDelay: 0, mag: 30, reload: 2.55, reserve: 150,
    spreadHip: 0.027, spreadAds: 0.0075, spreadMove: 0.012, heatPer: 0.0018, heatMax: 0.024, recoil: 1.15, kick: 0.36, adsZoom: 1.5, range: 260,
    sound: 'stg', muzzleScale: 0.95, hasBolt: false, hasMag: true,
    hip: [0.205, -0.215, -0.27], ads: [0.0, -0.074, -0.11], hipRot: [0.02, 0.055, 0.02], adsRot: [0, 0, 0],
  },
  luger: {
    id: 'luger', nameKey: 'w_luger', slot: 3, cls: 'pistol',
    dmg: 31, headMult: 2.2, rpm: 220, auto: false, bolt: 0, fireDelay: 0.26, mag: 8, reload: 1.8, reserve: 32,
    spreadHip: 0.022, spreadAds: 0.007, spreadMove: 0.012, heatPer: 0.006, heatMax: 0.03, recoil: 1.7, kick: 0.6, adsZoom: 1.25, range: 120,
    sound: 'pistol', muzzleScale: 0.75, hasBolt: false, hasMag: true,
    hip: [0.185, -0.185, -0.3], ads: [0.0, -0.062, -0.13], hipRot: [0.02, 0.05, 0.02], adsRot: [0, 0, 0],
  },
  panzerfaust: {
    id: 'panzerfaust', nameKey: 'w_panzerfaust', slot: 4, cls: 'launcher',
    dmg: 240, headMult: 1, rpm: 30, auto: false, bolt: 0, fireDelay: 1.05, mag: 1, reload: 2.9, reserve: 2,
    spreadHip: 0.022, spreadAds: 0.004, spreadMove: 0.015, heatPer: 0, heatMax: 0, recoil: 5.0, kick: 1.4, adsZoom: 1.4, range: 95,
    sound: 'rocket', muzzleScale: 1.7, hasBolt: false, hasMag: false, projectile: 'rocket', tankDmg: 620,
    hip: [0.24, -0.21, -0.22], ads: [0.0, -0.05, -0.08], hipRot: [0.03, 0.08, 0.05], adsRot: [0, 0, 0],
  },
};

let gunMaterials = null;
function getGunMaterials() {
  if (gunMaterials) return gunMaterials;
  const steel = metalTexture([46, 48, 46], 0.25);
  const dark = metalTexture([26, 27, 27], 0.2);
  const wood = woodTexture(false);
  const woodD = woodDark();
  gunMaterials = {
    steel: new THREE.MeshStandardMaterial({ map: steel, color: 0x9a9c9a, roughness: 0.42, metalness: 0.82 }),
    dark: new THREE.MeshStandardMaterial({ map: dark, color: 0x6a6c6c, roughness: 0.5, metalness: 0.75 }),
    wood: new THREE.MeshStandardMaterial({ map: wood, color: 0xb08a5e, roughness: 0.62, metalness: 0.05 }),
    woodDark: new THREE.MeshStandardMaterial({ map: woodD, color: 0x8a6238, roughness: 0.66, metalness: 0.05 }),
    olive: new THREE.MeshStandardMaterial({ color: 0x4f5638, roughness: 0.7, metalness: 0.2 }),
  };
  return gunMaterials;
}

function addBox(parent, mat, w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  parent.add(m);
  return m;
}

function addCyl(parent, mat, rt, rb, len, x, y, z, seg = 10, alongZ = true) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, len, seg), mat);
  if (alongZ) m.rotation.x = Math.PI / 2;
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}

function addSphere(parent, mat, r, x, y, z, seg = 8) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, seg, seg), mat);
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}

function setShadows(group) {
  group.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = false;
      o.receiveShadow = false;
      o.frustumCulled = false;
    }
  });
}

function buildKar98k(m) {
  const g = new THREE.Group();
  // stock & fore-end (wood)
  addBox(g, m.wood, 0.058, 0.1, 0.52, 0, -0.035, -0.08);
  addBox(g, m.wood, 0.062, 0.14, 0.24, 0, -0.055, 0.24);
  addBox(g, m.wood, 0.05, 0.022, 0.3, 0, 0.022, 0.2, 0.08);
  addBox(g, m.wood, 0.052, 0.062, 0.56, 0, -0.004, -0.6);
  addBox(g, m.wood, 0.05, 0.04, 0.3, 0, 0.0, -0.98, 0.01);
  // receiver & barrel
  addBox(g, m.steel, 0.046, 0.062, 0.26, 0, 0.038, -0.2);
  addCyl(g, m.steel, 0.011, 0.014, 0.86, 0, 0.042, -0.78, 10);
  addCyl(g, m.dark, 0.018, 0.018, 0.05, 0, 0.042, -1.22, 10);
  // bolt
  const bolt = new THREE.Group();
  addCyl(bolt, m.steel, 0.011, 0.011, 0.1, 0.01, 0, 0, 8);
  bolt.children[0].rotation.z = Math.PI / 2;
  addSphere(bolt, m.steel, 0.018, 0.074, 0, 0, 8);
  bolt.position.set(0.02, 0.048, -0.1);
  g.add(bolt);
  // rear sight + front sight
  addBox(g, m.dark, 0.034, 0.03, 0.05, 0, 0.088, -0.5);
  addBox(g, m.dark, 0.008, 0.028, 0.008, 0, 0.098, -1.2);
  addBox(g, m.dark, 0.014, 0.006, 0.02, 0, 0.088, -0.52);
  // trigger guard
  addBox(g, m.dark, 0.012, 0.04, 0.03, 0, -0.06, -0.02);
  // sling swivel
  addBox(g, m.dark, 0.06, 0.012, 0.02, 0, -0.06, -0.75);
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0.042, -1.27);
  g.add(muzzle);
  setShadows(g);
  return { group: g, muzzle, bolt, mag: null };
}

function buildMp40(m) {
  const g = new THREE.Group();
  // receiver tube
  addCyl(g, m.steel, 0.024, 0.024, 0.46, 0, 0.02, -0.28, 12);
  addCyl(g, m.dark, 0.012, 0.012, 0.22, 0, 0.02, -0.62, 10);
  addCyl(g, m.dark, 0.016, 0.016, 0.05, 0, 0.02, -0.74, 10);
  // mag housing + magazine
  addBox(g, m.steel, 0.034, 0.09, 0.07, 0, -0.035, -0.22);
  const mag = new THREE.Group();
  addBox(mag, m.dark, 0.03, 0.24, 0.048, 0, -0.12, 0, 0.06, 0, 0);
  addBox(mag, m.dark, 0.036, 0.02, 0.054, 0, -0.24, 0.008, 0.06, 0, 0);
  mag.position.set(0, -0.075, -0.22);
  g.add(mag);
  // grip
  addBox(g, m.woodDark, 0.042, 0.13, 0.06, 0, -0.075, -0.02, 0.22);
  // folded stock (rods)
  addBox(g, m.steel, 0.014, 0.018, 0.34, -0.035, 0.015, 0.16);
  addBox(g, m.steel, 0.014, 0.018, 0.34, 0.035, 0.015, 0.16);
  addBox(g, m.steel, 0.09, 0.055, 0.02, 0, 0.005, 0.33);
  // trigger guard
  addBox(g, m.dark, 0.02, 0.012, 0.09, 0, -0.075, 0.02);
  // sights
  addBox(g, m.dark, 0.03, 0.02, 0.03, 0, 0.056, -0.44);
  addBox(g, m.dark, 0.01, 0.022, 0.01, 0, 0.058, -0.72);
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0.02, -0.77);
  g.add(muzzle);
  setShadows(g);
  return { group: g, muzzle, bolt: null, mag };
}

function buildStg44(m) {
  const g = new THREE.Group();
  addBox(g, m.steel, 0.046, 0.072, 0.46, 0, 0.025, -0.32);
  addCyl(g, m.steel, 0.012, 0.013, 0.28, 0, 0.03, -0.68, 10);
  addCyl(g, m.dark, 0.017, 0.017, 0.05, 0, 0.03, -0.84, 10);
  // wooden stock
  addBox(g, m.woodDark, 0.05, 0.085, 0.32, 0, -0.012, 0.06, -0.06);
  addBox(g, m.woodDark, 0.055, 0.12, 0.2, 0, -0.03, 0.24, -0.04);
  addBox(g, m.woodDark, 0.05, 0.032, 0.36, 0, 0.052, -0.5);
  // curved magazine
  const mag = new THREE.Group();
  addBox(mag, m.dark, 0.03, 0.12, 0.05, 0, -0.06, 0, 0.12);
  addBox(mag, m.dark, 0.03, 0.12, 0.05, 0, -0.16, 0.028, 0.32);
  mag.position.set(0, -0.055, -0.26);
  g.add(mag);
  // grip
  addBox(g, m.woodDark, 0.04, 0.13, 0.055, 0, -0.07, -0.04, 0.26);
  // sights
  addBox(g, m.dark, 0.03, 0.028, 0.035, 0, 0.078, -0.46);
  addBox(g, m.dark, 0.009, 0.03, 0.009, 0, 0.086, -0.82);
  addBox(g, m.dark, 0.02, 0.02, 0.1, 0.03, 0.055, -0.16);
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0.03, -0.87);
  g.add(muzzle);
  setShadows(g);
  return { group: g, muzzle, bolt: null, mag };
}

function buildLuger(m) {
  const g = new THREE.Group();
  addBox(g, m.steel, 0.032, 0.046, 0.2, 0, 0.035, -0.16);
  addCyl(g, m.steel, 0.011, 0.011, 0.14, 0, 0.038, -0.33, 10);
  addBox(g, m.woodDark, 0.034, 0.115, 0.052, 0, -0.045, 0.0, 0.34);
  addBox(g, m.dark, 0.02, 0.02, 0.06, 0, 0.012, -0.1);
  addBox(g, m.dark, 0.008, 0.02, 0.008, 0, 0.066, -0.39);
  // toggle
  const bolt = new THREE.Group();
  addCyl(bolt, m.steel, 0.011, 0.011, 0.035, -0.022, 0, 0, 8);
  bolt.children[0].rotation.z = Math.PI / 2;
  addSphere(bolt, m.steel, 0.016, -0.042, 0, 0, 8);
  bolt.position.set(0, 0.06, -0.12);
  g.add(bolt);
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0.038, -0.41);
  g.add(muzzle);
  setShadows(g);
  return { group: g, muzzle, bolt, mag: null };
}

function buildPanzerfaust(m) {
  const g = new THREE.Group();
  addCyl(g, m.olive, 0.042, 0.046, 0.86, 0, 0.03, -0.28, 12);
  // warhead
  const head = new THREE.Group();
  addCyl(head, m.olive, 0.032, 0.085, 0.2, 0, 0, 0, 14);
  head.position.set(0, 0.03, -0.8);
  head.rotation.x = -Math.PI / 2;
  g.add(head);
  // sight & trigger
  addBox(g, m.dark, 0.026, 0.05, 0.03, 0, 0.085, -0.5);
  addBox(g, m.dark, 0.03, 0.09, 0.05, 0, -0.04, -0.06, 0.2);
  addBox(g, m.dark, 0.07, 0.014, 0.02, 0, 0.03, 0.14);
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0.03, -0.92);
  g.add(muzzle);
  setShadows(g);
  return { group: g, muzzle, bolt: null, mag: null };
}

const BUILDERS = { kar98k: buildKar98k, mp40: buildMp40, stg44: buildStg44, luger: buildLuger, panzerfaust: buildPanzerfaust };

export class WeaponSystem {
  constructor(game) {
    this.game = game;
    this.camera = game.camera;
    this.root = new THREE.Group();
    this.root.name = 'viewmodel';
    this.camera.add(this.root);
    this.models = {};
    this.current = null;
    this.slots = [];
    this.ammo = {};
    this.reserve = {};
    this.state = 'ready'; // ready | reloading | bolting | switching
    this.timer = 0;
    this.cooldown = 0;
    this.ads = false;
    this.adsT = 0;
    this.recoil = 0;
    this.bobT = 0;
    this.swayX = 0;
    this.swayY = 0;
    this.heat = 0;
    this.flags = {};
    this._autoReload = false;
    this._recoilPitch = 0;
    this._muzzleWorld = new THREE.Vector3();
    this._dir = new THREE.Vector3();
    this._baseFov = game.baseFov || 75;
  }

  _model(id) {
    if (!this.models[id]) {
      const m = getGunMaterials();
      const parts = BUILDERS[id](m);
      parts.group.visible = false;
      this.root.add(parts.group);
      parts.basePos = new THREE.Vector3();
      parts.baseQuat = new THREE.Quaternion();
      parts.baseMagY = parts.mag ? parts.mag.position.y : 0;
      parts.baseBoltZ = parts.bolt ? parts.bolt.position.z : 0;
      this.models[id] = parts;
    }
    return this.models[id];
  }

  initMission(loadout, reserveOverride = {}) {
    this.slots = loadout.filter((id) => WEAPON_DEFS[id]);
    for (const id of this.slots) {
      const def = WEAPON_DEFS[id];
      this.ammo[id] = def.mag;
      this.reserve[id] = reserveOverride[id] ?? def.reserve;
      this._model(id).group.visible = false;
    }
    this.grenades = reserveOverride.grenade ?? 3;
    this.current = null;
    this.state = 'ready';
    this.timer = 0;
    this.cooldown = 0;
    this.equip(this.slots[0], true);
  }

  get def() {
    return WEAPON_DEFS[this.current];
  }
  get mag() {
    return this.ammo[this.current] ?? 0;
  }
  get res() {
    return this.reserve[this.current] ?? 0;
  }

  equip(id, instant = false) {
    if (!id || !WEAPON_DEFS[id] || !this.slots.includes(id)) return;
    if (this.current === id && !instant) return;
    if (this.current === id && instant) {
      this._show(id);
      return;
    }
    this._pending = id;
    this.ads = false;
    if (instant) {
      this.current = id;
      this._show(id);
      this.state = 'ready';
      this.timer = 0;
      return;
    }
    this.state = 'switching';
    this.timer = 0.42;
    this._switched = false;
    if (this.game.audio && this.game.audio.ctx) this.game.audio._click(this.game.audio.ctx.currentTime, { freq: 900, gain: 0.12 });
  }

  _show(id) {
    for (const k in this.models) this.models[k].group.visible = k === id;
  }

  equipSlot(slot) {
    const id = this.slots.find((s) => WEAPON_DEFS[s].slot === slot);
    if (id) this.equip(id);
  }

  cycle(dir = 1) {
    if (!this.slots.length) return;
    const idx = this.slots.indexOf(this.current);
    const next = this.slots[(idx + dir + this.slots.length) % this.slots.length];
    this.equip(next);
  }

  startReload() {
    if (this.state !== 'ready' && this.state !== 'bolting') return;
    const def = this.def;
    if (!def || this.ammo[this.current] >= def.mag || this.reserve[this.current] <= 0) return;
    this.state = 'reloading';
    this.timer = def.reload;
    this._flags = { out: false, in: false, bolt: false };
    this.ads = false;
  }

  addReserve(ratio = 0.6) {
    for (const id of this.slots) {
      const def = WEAPON_DEFS[id];
      const add = Math.ceil(def.reserve * ratio);
      this.reserve[id] = Math.min(def.reserve * 2, (this.reserve[id] || 0) + add);
    }
    this.grenades = Math.min(6, this.grenades + 2);
  }

  setAds(v) {
    this.ads = v;
  }

  // ------------------------------------------------------------ firing
  _tryFire(input) {
    const def = this.def;
    if (!def) return;
    if (this.state !== 'ready' || this.cooldown > 0) return;
    if (this.game.player && !this.game.player.alive) return;
    const wants = def.auto ? input.fire : input.fireEdge;
    if (!wants) return;
    if (this.ammo[this.current] <= 0) {
      if (input.fireEdge || def.auto) {
        this.game.audio.dry();
        if (this.reserve[this.current] > 0) this.startReload();
        input.fireEdge = false;
      }
      return;
    }
    this._fireShot();
  }

  _fireShot() {
    const def = this.def;
    const game = this.game;
    this.ammo[this.current]--;
    this.cooldown = 60 / def.rpm;
    if (def.auto) this.cooldown = Math.max(this.cooldown, 0.055);

    // muzzle position in world
    const model = this.models[this.current];
    model.muzzle.getWorldPosition(this._muzzleWorld);
    this.camera.getWorldDirection(this._dir);

    const player = game.player;
    const moveK = clamp(player.horizontalSpeed / 4.3, 0, 1.5);
    const base = lerp(def.spreadHip, def.spreadAds, this.adsT);
    let spread = base * (1 + moveK * (this.adsT > 0.6 ? 0.4 : 1.7)) + this.heat;
    if (player.crouching) spread *= 0.72;
    if (player.sprinting) spread *= 1.8;
    spread = Math.min(spread, 0.09);
    this.heat = Math.min(def.heatMax, this.heat + def.heatPer * (1 + moveK));

    if (def.projectile === 'rocket') {
      game.playerRocket(def, this._muzzleWorld, this._dir);
      game.audio.shot('rocket', null, true);
      game.shake(0.5);
    } else {
      game.playerFire(def, spread, this._muzzleWorld, this._dir);
      game.audio.shot(def.sound, null, true);
      game.shake(def.cls === 'rifle' ? 0.32 : def.cls === 'pistol' ? 0.16 : 0.11);
    }
    // camera recoil
    game.addRecoil(def.recoil, (Math.random() - 0.5) * def.recoil * 0.45);
    this.recoil = Math.min(1.8, this.recoil + def.kick);
    this.swayX += (Math.random() - 0.5) * 0.03;
    this.swayY += 0.01 * def.kick;

    // eject + action
    if (def.bolt) {
      this.state = 'bolting';
      this.timer = def.bolt;
      this._boltSound = false;
    } else if (def.fireDelay > 0) {
      // semi-auto pistol: just cooldown via rpm (already set above)
    }
    if (this.ammo[this.current] <= 0) this._autoReload = true;
    // alert nearby enemies to gunfire
    game.alertEnemies(player.pos, def.cls === 'rifle' ? 70 : def.cls === 'launcher' ? 95 : 55, true);
    game.stats.shots++;
  }

  update(dt, input) {
    const def = this.def;
    if (!def) return;

    // look sway from mouse movement
    this.swayX = damp(this.swayX - (input.lookDX || 0) * 0.0007, 0, 9, dt);
    this.swayY = damp(this.swayY - (input.lookDY || 0) * 0.0007, 0, 9, dt);
    this.swayX = clamp(this.swayX, -0.09, 0.09);
    this.swayY = clamp(this.swayY, -0.07, 0.07);

    this.cooldown = Math.max(0, this.cooldown - dt);
    this.heat = Math.max(0, this.heat - dt * 0.06);
    this.recoil = damp(this.recoil, 0, 11, dt);

    const player = this.game.player;
    const canAds = player.alive && this.state !== 'reloading' && this.state !== 'switching';
    const wantAds = this.ads && canAds;
    this.adsT = damp(this.adsT, wantAds ? 1 : 0, 12, dt);
    this.game.targetFov = this._baseFov / lerp(1, def.adsZoom, easeInOut(this.adsT)) + (player.sprinting && !wantAds ? 4 : 0);

    // state machine
    if (this.state === 'switching') {
      this.timer -= dt;
      if (this.timer <= 0.21 && !this._switched) {
        this._switched = true;
        this.current = this._pending;
        this._show(this.current);
      }
      if (this.timer <= 0) {
        this.state = 'ready';
      }
    } else if (this.state === 'reloading') {
      const d = this.def;
      const elapsed = d.reload - this.timer;
      this.timer -= dt;
      const p = elapsed / d.reload;
      if (!this._flags.out && p > 0.14) {
        this._flags.out = true;
        this.game.audio.magOut();
      }
      if (!this._flags.in && p > 0.56) {
        this._flags.in = true;
        this.game.audio.magIn();
      }
      if (!this._flags.bolt && p > 0.84) {
        this._flags.bolt = true;
        if (d.hasBolt) this.game.audio.bolt();
        else this.game.audio._click(this.game.audio.ctx?.currentTime || 0, { freq: 1500, gain: 0.18 });
      }
      if (this.timer <= 0) {
        const need = d.mag - this.ammo[this.current];
        const take = Math.min(need, this.reserve[this.current]);
        this.ammo[this.current] += take;
        this.reserve[this.current] -= take;
        this.state = 'ready';
      }
    } else if (this.state === 'bolting') {
      this.timer -= dt;
      const elapsed = this.def.bolt - this.timer;
      if (!this._boltSound && elapsed > 0.18) {
        this._boltSound = true;
        this.game.audio.bolt();
      }
      if (this.timer <= 0) {
        this.state = 'ready';
        if (this.ammo[this.current] <= 0 && this.reserve[this.current] > 0) this._autoReload = true;
      }
    }
    if (this._autoReload && this.state === 'ready') {
      this._autoReload = false;
      if (this.ammo[this.current] <= 0 && this.reserve[this.current] > 0) this.startReload();
    }

    if (this.state === 'ready') this._tryFire(input);

    // ------------------------------------------------------------ viewmodel pose
    const model = this.models[this.current];
    if (!model) return;
    const speed = player.horizontalSpeed;
    this.bobT += dt * (3.2 + Math.min(7, speed * 1.7));
    const bobAmt = clamp(speed / 4.3, 0, 1.4) * (player.onGround ? 1 : 0.25) * lerp(1, 0.18, this.adsT);
    const bobX = Math.sin(this.bobT) * 0.011 * bobAmt;
    const bobY = Math.abs(Math.cos(this.bobT)) * 0.009 * bobAmt;

    const hip = def.hip, ads = def.ads, hipRot = def.hipRot, adsRot = def.adsRot;
    const k = easeInOut(clamp(this.adsT, 0, 1));
    let px = lerp(hip[0], ads[0], k) + bobX + this.swayX * lerp(1, 0.3, k);
    let py = lerp(hip[1], ads[1], k) - bobY - this.swayY * lerp(1, 0.3, k);
    let pz = lerp(hip[2], ads[2], k) + this.recoil * 0.07;
    let rx = lerp(hipRot[0], adsRot[0], k) - this.recoil * 0.12 + this.swayY * 0.9;
    let ry = lerp(hipRot[1], adsRot[1], k) - this.swayX * 1.1;
    let rz = lerp(hipRot[2], adsRot[2], k) + this.swayX * 0.6;

    // sprint pose (gun lowered)
    if (player.sprinting && this.adsT < 0.2 && this.state === 'ready') {
      px += 0.05 * Math.sin(this.bobT * 0.5);
      py -= 0.045;
      rx += 0.12;
      ry -= 0.24;
    }
    // reload / bolt / switch poses
    let magY = model.baseMagY;
    let boltAngle = 0, boltZ = model.baseBoltZ;
    if (this.state === 'reloading') {
      const d = this.def;
      const p = 1 - this.timer / d.reload;
      const dip = Math.sin(clamp(p / 0.24, 0, 1) * Math.PI * 0.5) * (1 - Math.sin(clamp((p - 0.86) / 0.14, 0, 1) * Math.PI * 0.5));
      py -= 0.16 * dip;
      pz += 0.06 * dip;
      rx -= 0.42 * dip;
      rz += 0.4 * dip;
      ry += 0.12 * dip;
      if (model.mag) {
        const mt = clamp((p - 0.1) / 0.72, 0, 1);
        magY -= 0.26 * Math.sin(mt * Math.PI);
      }
    } else if (this.state === 'bolting') {
      const p = 1 - this.timer / this.def.bolt;
      const w = Math.sin(clamp(p, 0, 1) * Math.PI);
      rx -= 0.1 * w;
      rz += 0.16 * w;
      py -= 0.025 * w;
      if (model.bolt) {
        const cyc = Math.sin(clamp((p - 0.15) / 0.7, 0, 1) * Math.PI);
        boltAngle = cyc * 1.25;
        boltZ = model.baseBoltZ + cyc * 0.085;
      }
    } else if (this.state === 'switching') {
      const p = 1 - this.timer / 0.42;
      const w = Math.sin(clamp(p, 0, 1) * Math.PI);
      py -= 0.2 * w;
      rx -= 0.5 * w;
      rz += 0.25 * w;
    }

    model.group.position.set(px, py, pz);
    model.group.rotation.set(rx, ry, rz);
    if (model.mag) model.mag.position.y = magY;
    if (model.bolt) {
      model.bolt.rotation.z = boltAngle;
      model.bolt.position.z = boltZ;
    }
    // additional bolt action on non-bolt guns (pistol toggle)
    if (model.bolt && !this.def.hasBolt && this.state !== 'bolting') {
      model.bolt.rotation.z = 0;
    }
  }

  muzzleWorld(out) {
    const model = this.models[this.current];
    if (model) model.muzzle.getWorldPosition(out);
    return out;
  }

  dispose() {
    this.camera.remove(this.root);
    this.root.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
    });
  }
}
