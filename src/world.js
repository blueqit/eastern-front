// World: procedural terrain, sky shader, day/night, weather, buildings, vegetation,
// flags, capture rings, collision and raycasting.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32, fbm, clamp, lerp, smoothstep } from './rng.js';
import {
  groundTexture, brickTexture, plasterTexture, woodTexture, roofTexture, concreteTexture,
  metalTexture, sandbagTexture, flagTexture, glowTexture,
} from './textures.js';
import { installWorldBuild } from './world-build.js';
import { installWorldProps } from './world-props.js';

const HALF = 210;
const PLAY = 186;
const SEG = 180;

const WEATHER = {
  clear: { cloud: 0.22, fog: 0.0021, light: 1.0, wind: 0.5, rain: 0, snow: 0 },
  cloudy: { cloud: 0.82, fog: 0.0036, light: 0.78, wind: 0.85, rain: 0, snow: 0 },
  fog: { cloud: 0.86, fog: 0.014, light: 0.6, wind: 0.3, rain: 0, snow: 0 },
  rain: { cloud: 0.92, fog: 0.0072, light: 0.56, wind: 1.15, rain: 1.0, snow: 0 },
  storm: { cloud: 1.0, fog: 0.0095, light: 0.42, wind: 1.8, rain: 1.35, snow: 0 },
  snow: { cloud: 0.88, fog: 0.0085, light: 0.7, wind: 0.9, rain: 0, snow: 1.0 },
  blizzard: { cloud: 0.97, fog: 0.0135, light: 0.5, wind: 2.3, rain: 0, snow: 1.75 },
  smoke: { cloud: 0.72, fog: 0.0085, light: 0.62, wind: 0.7, rain: 0, snow: 0 },
};

const SKY_VS = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  vec4 p = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * p;
  gl_Position.z = gl_Position.w;
}`;

const SKY_FS = /* glsl */ `
precision highp float;
varying vec3 vDir;
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uCloudLit;
uniform vec3 uCloudDark;
uniform float uCloud;
uniform float uNight;
uniform float uTime;
uniform float uFlash;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
float noise(vec2 p){
  vec2 i = floor(p); vec2 f = fract(p);
  f = f*f*(3.0-2.0*f);
  return mix(mix(hash(i), hash(i+vec2(1.0,0.0)), f.x), mix(hash(i+vec2(0.0,1.0)), hash(i+vec2(1.0,1.0)), f.x), f.y);
}
float fbm(vec2 p){
  float v = 0.0; float a = 0.5;
  mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
  for (int i = 0; i < 5; i++) { v += a * noise(p); p = m * p; a *= 0.5; }
  return v;
}
void main() {
  vec3 dir = normalize(vDir);
  float h = dir.y;
  vec3 sky = mix(uHorizon, uZenith, pow(clamp(h, 0.0, 1.0), 0.55));
  // below horizon fades into haze
  sky = mix(sky, uHorizon * 0.55, smoothstep(0.0, -0.12, h));
  // sun glow + disc
  float sunAmt = max(dot(dir, uSunDir), 0.0);
  sky += uSunColor * (pow(sunAmt, 1400.0) * 9.0 + pow(sunAmt, 22.0) * 0.32 + pow(sunAmt, 4.0) * 0.06);
  // stars
  if (uNight > 0.01) {
    vec2 suv = vec2(atan(dir.z, dir.x), asin(clamp(dir.y, -1.0, 1.0))) * vec2(110.0, 85.0);
    vec2 cell = floor(suv);
    float sh = hash(cell);
    float tw = 0.55 + 0.45 * sin(uTime * 2.2 + sh * 80.0);
    float star = step(0.986, sh) * smoothstep(0.45, 0.1, length(fract(suv) - 0.5)) * tw;
    sky += vec3(0.82, 0.88, 1.0) * star * uNight * (1.0 - uCloud * 0.85) * 1.7;
  }
  // moon (opposite the sun)
  vec3 moonDir = normalize(vec3(-uSunDir.x, max(0.35, -uSunDir.y * 0.6 + 0.3), -uSunDir.z));
  float mAmt = max(dot(dir, moonDir), 0.0);
  sky += vec3(0.78, 0.84, 1.0) * uNight * (pow(mAmt, 2600.0) * 4.0 + pow(mAmt, 90.0) * 0.16);
  // clouds on a projected plane
  if (h > -0.02) {
    vec2 cuv = dir.xz / (max(h, 0.0) + 0.14) * 0.85;
    cuv += vec2(uTime * 0.008 + 3.0, uTime * 0.003);
    float base = fbm(cuv * 1.15);
    float detail = fbm(cuv * 3.3 + 7.0);
    float n = base * 0.72 + detail * 0.28;
    float c = smoothstep(1.0 - uCloud * 0.92, 1.0 - uCloud * 0.92 + 0.26, n + 0.12);
    c *= smoothstep(-0.02, 0.14, h);
    float shade = smoothstep(0.25, 0.85, base + sunAmt * 0.35);
    vec3 cloudCol = mix(uCloudDark, uCloudLit, shade);
    cloudCol += uSunColor * pow(sunAmt, 8.0) * 0.35;
    sky = mix(sky, cloudCol, clamp(c * 0.94, 0.0, 1.0));
  }
  sky += vec3(0.75, 0.8, 0.95) * uFlash * (0.35 + 0.65 * clamp(h + 0.2, 0.0, 1.0));
  gl_FragColor = vec4(sky, 1.0);
}`;

export class World {
  constructor(scene, stage, quality = {}) {
    this.scene = scene;
    this.stage = stage;
    this.quality = quality;
    this.rng = mulberry32(stage.seed || 1);
    this.biome = stage.biome || 'fields';
    this.style = stage.style || (this.biome === 'urban' ? 'urban' : 'rural');
    this.colliders = [];
    this.flags = new Map();
    this.rings = new Map();
    this.flatSpots = [];
    this.time = 0;
    this.hour = stage.hour ?? 10;
    this.timeFlow = stage.timeFlow ?? 0.0035;
    this.weatherSeq = Array.isArray(stage.weather) ? stage.weather.slice().sort((a, b) => a.t - b.t) : [{ t: 0, type: stage.weather || 'clear' }];
    this.wx = { cloud: 0.3, fog: 0.0022, light: 1, wind: 0.5, rain: 0, snow: 0, type: 'clear' };
    this._wxTargets = { ...WEATHER[this.weatherSeq[0].type] || WEATHER.clear, type: this.weatherSeq[0].type };
    this.flash = 0;
    this._lightningT = 4 + this.rng() * 6;
    this.onLightning = null;
    this.surface = stage.biome === 'winter' ? 'snow' : 'dirt';
    this.weatherNow = this.weatherSeq[0].type;
    this.uTime = { value: 0 };
    this._tmpV = new THREE.Vector3();
    this._tmpV2 = new THREE.Vector3();
    this.root = new THREE.Group();
    this.root.name = 'world';
    scene.add(this.root);

    this._prepareSpots();
    this._buildTerrain();
    this._buildSky();
    this._buildLights();
    this._buildBuildings();
    this._buildVegetation();
    this._buildProps();
    this._initWeatherParticles();
    this._applySky(); // initial
  }

  // ------------------------------------------------------------ heightfield
  _baseHeight(x, z) {
    const s = this.stage.seed || 1;
    const amp = this.biome === 'steppe' ? 10 : 16;
    let h = (fbm(x * 0.0065 + 3.1, z * 0.0065 - 1.7, s, 4) - 0.5) * amp;
    h += (fbm(x * 0.028, z * 0.028, s + 11, 2) - 0.5) * 2.2;
    if (this.biome === 'urban') h *= 0.35;
    const edge = Math.max(Math.abs(x), Math.abs(z));
    if (edge > 160) h += (edge - 160) * (edge - 160) * 0.006; // gentle rim hills
    return h;
  }

  _prepareSpots() {
    const st = this.stage;
    const centers = [];
    if (st.playerStart) centers.push({ x: st.playerStart[0], z: st.playerStart[1], r: 11 });
    for (const o of st.objectives || []) {
      if (o.pos) centers.push({ x: o.pos[0], z: o.pos[1], r: o.type === 'capture' || o.type === 'hold' ? 20 : 13 });
    }
    if (st.villages) for (const v of st.villages) centers.push({ x: v[0], z: v[1], r: 30 });
    this.clusterCenters = centers.filter((c, i, arr) => arr.findIndex((d) => Math.hypot(d.x - c.x, d.z - c.z) < 14) === i);
    for (const c of centers) {
      const base = this._baseHeight(c.x, c.z);
      this.flatSpots.push({ x: c.x, z: c.z, r: c.r, h: base, base });
    }
  }

  heightAt(x, z) {
    let base = this._baseHeight(x, z);
    for (const s of this.flatSpots) {
      const d = Math.hypot(x - s.x, z - s.z);
      if (d < s.r) {
        const w = 1 - smoothstep(0.45, 1.0, d / s.r);
        base = lerp(base, s.h, w);
      }
    }
    return base;
  }

  surfaceAt(x, z) {
    return this.surface;
  }

  // ------------------------------------------------------------ terrain
  // ------------------------------------------------------------ sky & lights
  _buildSky() {
    const geo = new THREE.SphereGeometry(720, 40, 20);
    this.skyUniforms = {
      uZenith: { value: new THREE.Color(0x3f6fb5) },
      uHorizon: { value: new THREE.Color(0xcfd9e6) },
      uSunDir: { value: new THREE.Vector3(0.4, 0.7, 0.3) },
      uSunColor: { value: new THREE.Color(0xfff2dd) },
      uCloudLit: { value: new THREE.Color(0xffffff) },
      uCloudDark: { value: new THREE.Color(0x777c84) },
      uCloud: { value: 0.3 },
      uNight: { value: 0 },
      uTime: this.uTime,
      uFlash: { value: 0 },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.skyUniforms,
      vertexShader: SKY_VS,
      fragmentShader: SKY_FS,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    this.sky = new THREE.Mesh(geo, mat);
    this.sky.frustumCulled = false;
    this.sky.renderOrder = -10;
    this.root.add(this.sky);
    this.fog = new THREE.FogExp2(0xb8c4d4, 0.0022);
    this.scene.fog = this.fog;
    this.scene.background = new THREE.Color(0x0a0d12);
  }

  _buildLights() {
    this.hemi = new THREE.HemisphereLight(0xbfd4ee, 0x4a4535, 0.9);
    this.root.add(this.hemi);

    this.sun = new THREE.DirectionalLight(0xfff0d8, 3.0);
    this.sun.castShadow = !!this.quality.shadows;
    const sz = this.quality.shadowSize || 1024;
    this.sun.shadow.mapSize.set(sz, sz);
    this.sun.shadow.camera.near = 1;
    this.sun.shadow.camera.far = 240;
    const ext = 62;
    this.sun.shadow.camera.left = -ext;
    this.sun.shadow.camera.right = ext;
    this.sun.shadow.camera.top = ext;
    this.sun.shadow.camera.bottom = -ext;
    this.sun.shadow.bias = -0.0008;
    this.sun.shadow.normalBias = 0.05;
    this.root.add(this.sun);
    this.root.add(this.sun.target);
    this.root.add(this.sun.shadow.camera);
    this.sunDir = new THREE.Vector3(0.4, 0.7, 0.3);
    this.lightDir = new THREE.Vector3(0.4, 0.7, 0.3);
    this.moonDir = new THREE.Vector3(-0.35, 0.62, 0.45).normalize();
  }

  // ------------------------------------------------------------ buildings
  // ------------------------------------------------------------ vegetation
  // ------------------------------------------------------------ props / flags
  // ------------------------------------------------------------ weather particles
  // ------------------------------------------------------------ flags / rings
  setFlagOwner(id, team) {
    const f = this.flags.get(id);
    if (!f) return;
    f.owner = team;
    f.clothMat.map = flagTexture(team === 'player' ? 'axis' : 'soviet');
    f.clothMat.needsUpdate = true;
    f.raise = 0;
  }

  showRing(id, color = 0xd8b04a) {
    for (const [k, r] of this.rings) {
      r.visible = k === id;
      if (r.visible) r.material.color.setHex(color);
    }
    this._activeRing = id;
  }

  updateRings(dt, t) {
    if (!this._activeRing) return;
    const r = this.rings.get(this._activeRing);
    if (r) {
      r.material.opacity = 0.4 + Math.sin(t * 3.2) * 0.22;
    }
  }

  _updateFlags(dt) {
    const t = this.time;
    for (const [id, f] of this.flags) {
      const pos = f.cloth.geometry.attributes.position;
      const arr = pos.array;
      const base = f.base;
      for (let i = 0; i < arr.length; i += 3) {
        const bx = base[i];
        const by = base[i + 1];
        const prog = bx / 2.4;
        arr[i] = bx * (0.94 + Math.sin(t * 2 + by) * 0.06);
        arr[i + 1] = by + Math.sin(t * 2.6 + bx * 1.8) * 0.06 * prog;
        arr[i + 2] = Math.sin(t * 4.2 + bx * 2.6 + by * 1.4) * 0.17 * prog + Math.sin(t * 2.1 + by * 2) * 0.06 * prog;
      }
      pos.needsUpdate = true;
      f.cloth.geometry.computeVertexNormals();
      const targetY = f.baseY - 3.2 + f.raise * 3.2;
      f.raise = Math.min(1, f.raise + dt * 0.6);
      f.cloth.position.y = targetY + f.raise * 0.2;
    }
  }

  // ------------------------------------------------------------ collision / raycast
  collide(pos, radius, feetY, headY) {
    let hit = false;
    // world bounds
    if (pos.x > PLAY) { pos.x = PLAY; hit = true; }
    if (pos.x < -PLAY) { pos.x = -PLAY; hit = true; }
    if (pos.z > PLAY) { pos.z = PLAY; hit = true; }
    if (pos.z < -PLAY) { pos.z = -PLAY; hit = true; }
    for (const b of this.colliders) {
      if (b.maxY < feetY + 0.35 || b.minY > headY) continue;
      const nx = clamp(pos.x, b.minX, b.maxX);
      const nz = clamp(pos.z, b.minZ, b.maxZ);
      let dx = pos.x - nx;
      let dz = pos.z - nz;
      const d2 = dx * dx + dz * dz;
      if (d2 < radius * radius) {
        hit = true;
        if (d2 > 1e-6) {
          const d = Math.sqrt(d2);
          const push = radius - d;
          pos.x += (dx / d) * push;
          pos.z += (dz / d) * push;
        } else {
          // inside box: push out along smallest overlap
          const left = pos.x - b.minX, right = b.maxX - pos.x, top = pos.z - b.minZ, bot = b.maxZ - pos.z;
          const m = Math.min(left, right, top, bot);
          if (m === left) pos.x = b.minX - radius;
          else if (m === right) pos.x = b.maxX + radius;
          else if (m === top) pos.z = b.minZ - radius;
          else pos.z = b.maxZ + radius;
        }
      }
    }
    return hit;
  }

  raycast(origin, dir, maxDist = 300) {
    let best = maxDist;
    let bestNormal = null;
    let bestSurface = null;
    // terrain march
    const limit = Math.min(best, 280);
    let prevT = 0.2;
    const step = 1.1;
    for (let t = prevT; t < limit; t += step) {
      const x = origin.x + dir.x * t;
      const y = origin.y + dir.y * t;
      const z = origin.z + dir.z * t;
      if (Math.abs(x) > HALF || Math.abs(z) > HALF) continue;
      const h = this.heightAt(x, z);
      if (y < h) {
        let lo = prevT, hi = t;
        for (let k = 0; k < 7; k++) {
          const mid = (lo + hi) / 2;
          const mx = origin.x + dir.x * mid, my = origin.y + dir.y * mid, mz = origin.z + dir.z * mid;
          if (my < this.heightAt(mx, mz)) hi = mid;
          else lo = mid;
        }
        if (lo < best) {
          best = lo;
          const px = origin.x + dir.x * lo, pz = origin.z + dir.z * lo;
          const e = 0.7;
          const n = new THREE.Vector3(
            this.heightAt(px - e, pz) - this.heightAt(px + e, pz),
            2 * e,
            this.heightAt(px, pz - e) - this.heightAt(px, pz + e)
          ).normalize();
          bestNormal = n;
          bestSurface = this.surface;
        }
        break;
      }
      prevT = t;
    }
    // boxes
    for (const b of this.colliders) {
      const invx = 1 / (dir.x || 1e-9);
      const invy = 1 / (dir.y || 1e-9);
      const invz = 1 / (dir.z || 1e-9);
      let t1 = (b.minX - origin.x) * invx;
      let t2 = (b.maxX - origin.x) * invx;
      let tmin = Math.min(t1, t2), tmax = Math.max(t1, t2);
      let axis = 0;
      t1 = (b.minY - origin.y) * invy;
      t2 = (b.maxY - origin.y) * invy;
      let tmn = Math.min(t1, t2), tmx = Math.max(t1, t2);
      if (tmn > tmin) { tmin = tmn; axis = 1; }
      tmax = Math.min(tmax, tmx);
      t1 = (b.minZ - origin.z) * invz;
      t2 = (b.maxZ - origin.z) * invz;
      tmn = Math.min(t1, t2);
      tmx = Math.max(t1, t2);
      if (tmn > tmin) { tmin = tmn; axis = 2; }
      tmax = Math.min(tmax, tmx);
      if (tmax >= tmin && tmin > 0.05 && tmin < best) {
        best = tmin;
        const n = new THREE.Vector3(0, 0, 0);
        if (axis === 0) n.x = dir.x > 0 ? -1 : 1;
        else if (axis === 1) n.y = dir.y > 0 ? -1 : 1;
        else n.z = dir.z > 0 ? -1 : 1;
        bestNormal = n;
        bestSurface = b.surface || 'dirt';
      }
    }
    if (bestNormal) {
      return {
        dist: best,
        point: new THREE.Vector3(origin.x + dir.x * best, origin.y + dir.y * best, origin.z + dir.z * best),
        normal: bestNormal,
        surface: bestSurface || 'dirt',
      };
    }
    return null;
  }

  // ------------------------------------------------------------ update
  update(dt, camera) {
    this.time += dt;
    this.uTime.value = this.time;
    this.hour = (this.hour + dt * this.timeFlow) % 24;

    // weather sequence
    const elapsed = this.time;
    let targetType = this.weatherSeq[0].type;
    for (const w of this.weatherSeq) if (elapsed >= w.t) targetType = w.type;
    this.weatherNow = targetType;
    const tgt = WEATHER[targetType] || WEATHER.clear;
    const k = 1 - Math.exp(-dt * 0.5);
    const w = this.wx;
    w.cloud += (tgt.cloud - w.cloud) * k;
    w.fog += (tgt.fog - w.fog) * k;
    w.light += (tgt.light - w.light) * k;
    w.wind += (tgt.wind - w.wind) * k;
    w.rain += (tgt.rain - w.rain) * k;
    w.snow += (tgt.snow - w.snow) * k;
    w.type = targetType;

    // lightning
    if (targetType === 'storm' && this._nightFactor < 0.9) {
      this._lightningT -= dt;
      if (this._lightningT <= 0) {
        this._lightningT = 3.5 + this.rng() * 7;
        this.flash = 0.8 + this.rng() * 0.4;
        this.fog.color.offsetHSL(0, 0, 0.12);
        if (this.onLightning) this.onLightning(0.25 + this.rng() * 0.9, this.flash);
      }
    }
    if (this.flash > 0) this.flash = Math.max(0, this.flash - dt * 2.6);

    this._applySky();

    // sun target follows player
    if (camera) {
      const px = Math.round(camera.position.x / 4) * 4;
      const pz = Math.round(camera.position.z / 4) * 4;
      this.sun.position.set(px + this.lightDir.x * 95, camera.position.y + this.lightDir.y * 95, pz + this.lightDir.z * 95);
      this.sun.target.position.set(px, camera.position.y - 2, pz);
      this.sun.target.updateMatrixWorld();
      this.sky.position.copy(camera.position);
      this._updateWeatherParticles(dt, camera);
    }
    this._updateFlags(dt);
    this.updateRings(dt, this.time);
  }

  // used by game to switch weather immediately (e.g. stage scripting)
  forceWeather(type) {
    this.weatherSeq = [{ t: 0, type }];
  }

  dispose() {
    const scene = this.scene;
    scene.remove(this.root);
    this.root.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) {
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const mm of mats) {
          if (mm === this.sky.material) continue;
          mm.dispose && mm.dispose();
        }
      }
    });
    if (this._ownedTex) for (const t of this._ownedTex) t.dispose();
    scene.fog = null;
  }
}

installWorldBuild(World);
installWorldProps(World);
