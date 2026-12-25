// World construction (terrain, sky shader, buildings) as a World prototype mixin.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32, fbm, clamp, lerp, smoothstep } from './rng.js';
import {
  groundTexture, brickTexture, plasterTexture, woodTexture, roofTexture, concreteTexture,
  metalTexture, sandbagTexture, flagTexture, glowTexture,
} from './textures.js';

const HALF = 210;
const PLAY = 186;
const SEG = 180;

export function installWorldBuild(World) {
  Object.assign(World.prototype, {
  _buildTerrain() {
    const geo = new THREE.PlaneGeometry(HALF * 2, HALF * 2, SEG, SEG);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const c = new THREE.Color();
    const s = this.stage.seed || 1;
    // road polyline through objectives & start
    const pts = [];
    if (this.stage.playerStart) pts.push(this.stage.playerStart);
    for (const o of this.stage.objectives || []) if (o.pos) pts.push(o.pos);
    for (const v of this.stage.villages || []) pts.push(v);
    this.roadPts = pts;
    const biomeTint = {
      fields: [1.0, 1.0, 0.92],
      autumn: [1.02, 0.95, 0.84],
      winter: [1.06, 1.08, 1.12],
      steppe: [1.04, 0.98, 0.86],
      forest: [0.92, 1.0, 0.86],
      urban: [0.98, 0.96, 0.93],
    }[this.biome] || [1, 1, 1];
    const dirtCol = this.biome === 'winter' ? [0.88, 0.9, 0.94] : this.biome === 'urban' ? [0.72, 0.68, 0.62] : [0.82, 0.7, 0.52];
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const h = this.heightAt(x, z);
      pos.setY(i, h);
      const n1 = fbm(x * 0.02 + 9, z * 0.02, s + 3, 3);
      const n2 = fbm(x * 0.09, z * 0.09, s + 5, 2);
      // slope from analytic derivative
      const e = 1.2;
      const slope = Math.min(1, Math.hypot(this.heightAt(x + e, z) - h, this.heightAt(x, z + e) - h) / e * 1.6);
      let r = (0.78 + n1 * 0.34 + (n2 - 0.5) * 0.12) * biomeTint[0];
      let g = (0.78 + n1 * 0.34 + (n2 - 0.5) * 0.12) * biomeTint[1];
      let b = (0.74 + n1 * 0.3 + (n2 - 0.5) * 0.12) * biomeTint[2];
      // flat spots = trodden earth / rubble
      let flatW = 0;
      for (const sp of this.flatSpots) {
        const d = Math.hypot(x - sp.x, z - sp.z);
        if (d < sp.r * 0.7) flatW = Math.max(flatW, 1 - smoothstep(0.3, 0.7, d / sp.r));
      }
      // road ribbon
      let roadW = 0;
      for (let k = 0; k < pts.length - 1; k++) {
        const ax = pts[k][0], az = pts[k][1], bx = pts[k + 1][0], bz = pts[k + 1][1];
        const abx = bx - ax, abz = bz - az;
        const t = clamp(((x - ax) * abx + (z - az) * abz) / (abx * abx + abz * abz || 1), 0, 1);
        const d = Math.hypot(x - (ax + abx * t), z - (az + abz * t));
        if (d < 5.5) roadW = Math.max(roadW, 1 - smoothstep(2.2, 5.5, d));
      }
      const dirtW = Math.max(flatW * 0.55, roadW * 0.85, slope * 0.55);
      r = lerp(r, dirtCol[0] * (0.85 + n2 * 0.3), dirtW);
      g = lerp(g, dirtCol[1] * (0.85 + n2 * 0.3), dirtW);
      b = lerp(b, dirtCol[2] * (0.85 + n2 * 0.3), dirtW);
      colors[i * 3] = clamp(r, 0, 1.3);
      colors[i * 3 + 1] = clamp(g, 0, 1.3);
      colors[i * 3 + 2] = clamp(b, 0, 1.3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const tex = groundTexture(this.biome).clone();
    tex.needsUpdate = true;
    tex.repeat.set(64, 64);
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      vertexColors: true,
      roughness: 0.97,
      metalness: 0.0,
      color: 0xffffff,
    });
    this.terrain = new THREE.Mesh(geo, mat);
    this.terrain.receiveShadow = true;
    this.terrain.name = 'terrain';
    this.root.add(this.terrain);
  },
  _applySky() {
    const hour = ((this.hour % 24) + 24) % 24;
    const a = ((hour - 6) / 12) * Math.PI;
    const elev = Math.sin(a);
    const sunDir = this._tmpSun || (this._tmpSun = new THREE.Vector3());
    sunDir.set(Math.cos(a) * 0.82, elev, 0.32 + Math.cos(a) * 0.15).normalize();
    this.sunDir.copy(sunDir);
    const day = clamp((elev + 0.05) / 0.3, 0, 1);
    const night = 1 - day;
    const sunset = clamp(1 - Math.abs(elev) / 0.3, 0, 1) * clamp((elev + 0.16) / 0.16, 0, 1);
    const w = this.wx;
    // base palettes
    const dayZ = [0.13, 0.3, 0.62], dayH = [0.6, 0.7, 0.82];
    const setH = [0.98, 0.46, 0.2], setZ = [0.22, 0.24, 0.46];
    const nightZ = [0.008, 0.012, 0.032], nightH = [0.025, 0.035, 0.07];
    let zr = lerp(nightZ[0], dayZ[0], day), zg = lerp(nightZ[1], dayZ[1], day), zb = lerp(nightZ[2], dayZ[2], day);
    let hr = lerp(nightH[0], dayH[0], day), hg = lerp(nightH[1], dayH[1], day), hb = lerp(nightH[2], dayH[2], day);
    hr = lerp(hr, setH[0], sunset * 0.85); hg = lerp(hg, setH[1], sunset * 0.85); hb = lerp(hb, setH[2], sunset * 0.85);
    zr = lerp(zr, setZ[0], sunset * 0.4); zg = lerp(zg, setZ[1], sunset * 0.4); zb = lerp(zb, setZ[2], sunset * 0.4);
    // overcast desaturates
    const ov = clamp(w.cloud, 0, 1) * 0.85;
    const gz = lerp(0.05, 0.4, day) * (0.55 + w.light * 0.4);
    const gh = lerp(0.07, 0.62, day) * (0.55 + w.light * 0.4);
    zr = lerp(zr, gz, ov); zg = lerp(zg, gz, ov); zb = lerp(zb, gz * 1.05, ov);
    hr = lerp(hr, gh, ov); hg = lerp(hg, gh, ov); hb = lerp(hb, gh * 1.03, ov);
    if (this.weatherNow === 'smoke') {
      hr = lerp(hr, 0.55 * (0.4 + day * 0.6), 0.5);
      hg = lerp(hg, 0.42 * (0.4 + day * 0.6), 0.5);
      hb = lerp(hb, 0.32 * (0.4 + day * 0.6), 0.5);
    }
    const u = this.skyUniforms;
    u.uZenith.value.setRGB(zr, zg, zb);
    u.uHorizon.value.setRGB(hr, hg, hb);
    u.uSunDir.value.copy(sunDir);
    const sc = clamp(elev / 0.45, 0, 1);
    u.uSunColor.value.setRGB(lerp(1.0, 1.0, sc), lerp(0.52, 0.92, sc), lerp(0.24, 0.8, sc));
    const cl = 0.35 + day * 0.65;
    u.uCloudLit.value.setRGB(1.0 * cl * (0.75 + w.light * 0.25), 0.97 * cl * (0.75 + w.light * 0.25), 0.95 * cl * (0.75 + w.light * 0.25));
    u.uCloudDark.value.setRGB(0.22 + day * 0.22, 0.24 + day * 0.23, 0.28 + day * 0.25);
    u.uCloud.value = w.cloud;
    u.uNight.value = night;
    u.uFlash.value = this.flash;

    // fog
    const fr = lerp(hr, 0.7, 0.08), fg = lerp(hg, 0.72, 0.08), fb = lerp(hb, 0.75, 0.08);
    this.fog.color.setRGB(fr, fg, fb);
    this.fog.density = w.fog;

    // directional light: sun by day, moon by night
    const useSun = elev > -0.02;
    this.lightDir.copy(useSun ? sunDir : this.moonDir);
    if (this.lightDir.y < 0.08) this.lightDir.y = 0.08;
    this.lightDir.normalize();
    const lightPow = this.quality.shadows ? 1 : 1;
    if (useSun) {
      this.sun.color.setRGB(1.0, lerp(0.62, 0.95, sc), lerp(0.4, 0.86, sc));
      this.sun.intensity = day * w.light * 3.1 * lightPow;
    } else {
      this.sun.color.setRGB(0.55, 0.66, 0.98);
      this.sun.intensity = (0.42 + 0.1 * (1 - w.cloud)) * w.light * lightPow;
    }
    u.uSunDir.value.copy(sunDir);
    // hemisphere
    this.hemi.color.setRGB(lerp(0.16, 0.62, day), lerp(0.2, 0.72, day), lerp(0.34, 0.9, day));
    this.hemi.groundColor.setRGB(lerp(0.07, 0.32, day) * (1 + (this.biome === 'winter' ? 0.4 : 0)), lerp(0.07, 0.3, day), lerp(0.08, 0.24, day));
    this.hemi.intensity = (0.34 + day * 0.7) * (0.55 + w.light * 0.55);
    this._dayFactor = day;
    this._nightFactor = night;
  },
  _addBoxCollider(cx, cz, w, d, y0, y1, surface = 'wood') {
    this.colliders.push({
      minX: cx - w / 2, maxX: cx + w / 2,
      minZ: cz - d / 2, maxZ: cz + d / 2,
      minY: y0, maxY: y1, surface,
    });
  },
  _materials() {
    if (this._mats) return this._mats;
    const rep = (tex, rx, ry) => {
      const t = tex.clone();
      t.needsUpdate = true;
      t.repeat.set(rx, ry);
      return t;
    };
    const brick = brickTexture();
    const plaster = plasterTexture();
    const wood = woodTexture(false);
    const woodD = woodTexture(true);
    const roof = roofTexture();
    const concrete = concreteTexture();
    const metal = metalTexture([72, 78, 74], 0.6);
    const sandbag = sandbagTexture();
    const m = {
      brick: new THREE.MeshStandardMaterial({ map: rep(brick, 2, 2), roughness: 0.95 }),
      brickRuin: new THREE.MeshStandardMaterial({ map: rep(brick, 2, 2), roughness: 0.98, color: 0xb8b0a4 }),
      plaster: new THREE.MeshStandardMaterial({ map: rep(plaster, 2, 2), roughness: 0.94 }),
      wood: new THREE.MeshStandardMaterial({ map: rep(wood, 2, 2), roughness: 0.9 }),
      woodDark: new THREE.MeshStandardMaterial({ map: rep(woodD, 2, 2), roughness: 0.92 }),
      roof: new THREE.MeshStandardMaterial({ map: rep(roof, 3, 2), roughness: 0.92 }),
      roofSnow: new THREE.MeshStandardMaterial({ map: rep(roof, 3, 2), roughness: 0.9, color: 0xe8eef4 }),
      concrete: new THREE.MeshStandardMaterial({ map: rep(concrete, 2, 2), roughness: 0.96 }),
      metal: new THREE.MeshStandardMaterial({ map: rep(metal, 1, 1), roughness: 0.62, metalness: 0.45 }),
      sandbag: new THREE.MeshStandardMaterial({ map: rep(sandbag, 1, 1), roughness: 0.96 }),
      window: new THREE.MeshStandardMaterial({ color: 0x12161a, roughness: 0.25, metalness: 0.3, emissive: 0x1a1206, emissiveIntensity: 0.3 }),
      windowLit: new THREE.MeshStandardMaterial({ color: 0x3a2c16, roughness: 0.3, emissive: 0xffa244, emissiveIntensity: 1.6 }),
      door: new THREE.MeshStandardMaterial({ color: 0x2a1c10, roughness: 0.9 }),
      rubble: new THREE.MeshStandardMaterial({ map: rep(concrete, 2, 2), roughness: 0.97, color: 0x8d867a }),
      white: new THREE.MeshStandardMaterial({ color: 0xd8dde2, roughness: 0.9 }),
    };
    this._mats = m;
    return m;
  },
  _roof(w, d, h, mat, overhang = 0.4) {
    const g = new THREE.Group();
    const hw = w / 2 + overhang;
    const hd = d / 2 + overhang;
    const angle = Math.atan2(h, hw);
    const slopeLen = Math.hypot(hw, h);
    const geo = new THREE.BoxGeometry(slopeLen + 0.05, 0.14, hd * 2);
    const r1 = new THREE.Mesh(geo, mat);
    r1.position.set(hw / 2, h / 2, 0);
    r1.rotation.z = -angle;
    const r2 = new THREE.Mesh(geo, mat);
    r2.position.set(-hw / 2, h / 2, 0);
    r2.rotation.z = angle;
    r1.castShadow = r2.castShadow = true;
    r1.receiveShadow = r2.receiveShadow = true;
    g.add(r1, r2);
    // gables
    const gable = new THREE.BufferGeometry();
    const gy = -0.02;
    const verts = new Float32Array([
      -w / 2, gy, 0, w / 2, gy, 0, 0, h - 0.05, 0,
    ]);
    gable.setAttribute('position', new THREE.BufferAttribute(verts, 3));
    gable.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0.5, 1], 2));
    gable.computeVertexNormals();
    const gm1 = new THREE.Mesh(gable, mat);
    gm1.position.z = d / 2 - 0.02;
    const gm2 = new THREE.Mesh(gable, mat);
    gm2.position.z = -d / 2 + 0.02;
    g.add(gm1, gm2);
    return g;
  },
  _makeHouse(x, z, rotY, w, d, floors, wallMat, roofMat, litChance = 0.35) {
    const m = this._materials();
    const g = new THREE.Group();
    const h = 2.9 * floors + 0.3;
    const walls = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
    walls.position.y = h / 2;
    walls.castShadow = true;
    walls.receiveShadow = true;
    g.add(walls);
    // foundation strip
    const base = new THREE.Mesh(new THREE.BoxGeometry(w + 0.15, 0.5, d + 0.15), m.concrete);
    base.position.y = 0.25;
    g.add(base);
    const roof = this._roof(w, d, Math.min(2.4, w * 0.36), roofMat);
    roof.position.y = h;
    g.add(roof);
    // door and windows on both long faces
    const addWin = (side) => {
      const zz = side * (d / 2 + 0.02);
      const count = Math.max(1, Math.floor(w / 2.6));
      for (let i = 0; i < count; i++) {
        for (let f = 0; f < floors; f++) {
          const wx = -w / 2 + (i + 0.5) * (w / count);
          const win = new THREE.Mesh(new THREE.BoxGeometry(0.85, 1.05, 0.08), this.rng() < litChance ? m.windowLit : m.window);
          win.position.set(wx, 1.75 + f * 2.9, zz);
          g.add(win);
        }
      }
      if (side > 0) {
        const door = new THREE.Mesh(new THREE.BoxGeometry(0.95, 2.0, 0.1), m.door);
        door.position.set(w / 2 - 1.1, 1.0, d / 2 + 0.02);
        g.add(door);
      }
    };
    addWin(1);
    addWin(-1);
    // chimney
    const chim = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.6, 0.55), m.brick);
    chim.position.set(-w * 0.28, h + 1.0, -d * 0.1);
    chim.castShadow = true;
    g.add(chim);
    g.position.set(x, this.heightAt(x, z), z);
    g.rotation.y = rotY;
    this.root.add(g);
    // AABB collider (axis aligned: swap w/d for 90°)
    const rotated = Math.abs(Math.sin(rotY)) > 0.5;
    const cw = rotated ? d : w;
    const cd = rotated ? w : d;
    this._addBoxCollider(x, z, cw, cd, g.position.y, g.position.y + h + 1.5, 'brick');
    return g;
  },
  _makeRuin(x, z, rotY, w, d, h, matName = 'brickRuin') {
    const m = this._materials();
    const g = new THREE.Group();
    const mat = m[matName];
    const th = 0.45;
    const rot = Math.abs(Math.sin(rotY)) > 0.5;
    const cw = rot ? d : w;
    const cd = rot ? w : d;
    const gy = this.heightAt(x, z);
    // wall segments around rectangle with gaps and varied heights
    const walls = [
      { x: 0, z: d / 2, len: w, alongX: true },
      { x: 0, z: -d / 2, len: w, alongX: true },
      { x: w / 2, z: 0, len: d, alongX: false },
      { x: -w / 2, z: 0, len: d, alongX: false },
    ];
    for (const wall of walls) {
      let cursor = -wall.len / 2;
      while (cursor < wall.len / 2 - 1) {
        const segLen = Math.min(wall.len / 2 - cursor, 2 + this.rng() * 3.2);
        const mid = cursor + segLen / 2;
        const broken = this.rng() < 0.35;
        const segH = broken ? h * (0.25 + this.rng() * 0.5) : h * (0.7 + this.rng() * 0.3);
        const geo = wall.alongX ? new THREE.BoxGeometry(segLen, segH, th) : new THREE.BoxGeometry(th, segH, segLen);
        const mesh = new THREE.Mesh(geo, mat);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        if (wall.alongX) mesh.position.set(mid, gy + segH / 2, wall.z);
        else mesh.position.set(wall.x, gy + segH / 2, mid);
        g.add(mesh);
        cursor += segLen + (this.rng() < 0.55 ? 0.9 + this.rng() * 1.6 : 0);
      }
    }
    // rubble mound
    for (let i = 0; i < 3; i++) {
      const r = new THREE.Mesh(new THREE.DodecahedronGeometry(0.5 + this.rng() * 0.7, 0), m.rubble);
      r.position.set((this.rng() - 0.5) * w * 0.6, gy + 0.25, (this.rng() - 0.5) * d * 0.6);
      r.rotation.set(this.rng() * 3, this.rng() * 3, this.rng() * 3);
      r.castShadow = true;
      g.add(r);
    }
    g.position.set(x, 0, z);
    this.root.add(g);
    this._addBoxCollider(x, z, cw, cd, gy, gy + h, 'brick');
    return g;
  },
  _makeFactory(x, z, w, d) {
    const m = this._materials();
    const g = new THREE.Group();
    const h = 7.5;
    const gy = this.heightAt(x, z);
    const walls = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m.brick);
    walls.position.y = gy + h / 2;
    walls.castShadow = true;
    walls.receiveShadow = true;
    g.add(walls);
    // sawtooth roof
    for (let i = 0; i < 3; i++) {
      const roof = new THREE.Mesh(new THREE.BoxGeometry(w / 3.2, 0.2, d + 0.4), m.roof);
      roof.position.set(-w / 3 + i * (w / 3), gy + h + 0.9, 0);
      roof.rotation.z = 0.35;
      g.add(roof);
    }
    // tall chimney
    const ch = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.2, 18, 10), m.brickRuin);
    ch.position.set(x + w * 0.32, gy + 9, z - d * 0.2);
    ch.castShadow = true;
    this.root.add(ch);
    // big doorway
    const door = new THREE.Mesh(new THREE.BoxGeometry(3.2, 3.6, 0.2), m.door);
    door.position.set(0, gy + 1.8, d / 2 + 0.05);
    g.add(door);
    g.position.set(x, 0, z);
    this.root.add(g);
    this._addBoxCollider(x, z, w, d, gy, gy + h + 2, 'brick');
    return g;
  },
  _buildBuildings() {
    const rng = this.rng;
    const winter = this.biome === 'winter';
    const side = this.style;
    const centers = this.clusterCenters.slice();
    let built = 0;
    for (const c of centers) {
      const cy = this.heightAt(c.x, c.z);
      if (side === 'urban') {
        const n = 5 + Math.floor(rng() * 4);
        for (let i = 0; i < n && built < 46; i++) {
          const ang = rng() * Math.PI * 2;
          const rad = 17 + rng() * 22;
          const bx = clamp(c.x + Math.cos(ang) * rad, -PLAY + 12, PLAY - 12);
          const bz = clamp(c.z + Math.sin(ang) * rad, -PLAY + 12, PLAY - 12);
          if (!this._spotFree(bx, bz, 9)) continue;
          const w = 9 + rng() * 6, d = 8 + rng() * 6;
          if (i === 0 && rng() < 0.5) {
            this._makeFactory(bx, bz, 14 + rng() * 5, 9 + rng() * 3);
          } else {
            this._makeRuin(bx, bz, (Math.floor(rng() * 4) * Math.PI) / 2, w, d, 5 + rng() * 5.5, rng() < 0.5 ? 'brickRuin' : 'concrete');
          }
          built++;
        }
        // a few low sandbag/street barriers later
      } else {
        const n = side === 'forest' ? 2 + Math.floor(rng() * 2) : 3 + Math.floor(rng() * 3);
        for (let i = 0; i < n && built < 40; i++) {
          const ang = rng() * Math.PI * 2;
          const rad = 16 + rng() * 18;
          const bx = clamp(c.x + Math.cos(ang) * rad, -PLAY + 12, PLAY - 12);
          const bz = clamp(c.z + Math.sin(ang) * rad, -PLAY + 12, PLAY - 12);
          if (!this._spotFree(bx, bz, 8)) continue;
          const w = 5.5 + rng() * 3.5, d = 4.2 + rng() * 2.6;
          const rot = (Math.floor(rng() * 4) * Math.PI) / 2;
          const isBrick = this.biome === 'urban' ? rng() < 0.8 : rng() < (this.biome === 'steppe' ? 0.6 : 0.3);
          const wallMat = isBrick ? (this._materials()).brick : rng() < 0.5 ? (this._materials()).wood : (this._materials()).plaster;
          const roofMat = winter ? this._materials().roofSnow : this._materials().roof;
          this._makeHouse(bx, bz, rot, w, d, rng() < 0.35 ? 2 : 1, wallMat, roofMat, this._nightFactor > 0.3 ? 0.3 : 0.12);
          built++;
        }
      }
    }
    // fences / debris near clusters
    for (const c of this.clusterCenters) {
      if (this.style === 'urban') this._addRubbleField(c.x, c.z, 14, 26, 10);
    }
  },
  _spotFree(x, z, minDist) {
    if (Math.abs(x) > PLAY - 12 || Math.abs(z) > PLAY - 12) return false;
    for (const b of this.colliders) {
      const nx = clamp(x, b.minX, b.maxX);
      const nz = clamp(z, b.minZ, b.maxZ);
      if (Math.hypot(x - nx, z - nz) < minDist) return false;
    }
    return true;
  },
  _addRubbleField(cx, cz, rMin, rMax, count) {
    const m = this._materials();
    const geo = new THREE.DodecahedronGeometry(1, 0);
    const inst = new THREE.InstancedMesh(geo, m.rubble, count);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < count; i++) {
      const a = this.rng() * Math.PI * 2;
      const r = rMin + this.rng() * (rMax - rMin);
      const x = clamp(cx + Math.cos(a) * r, -PLAY + 6, PLAY - 6);
      const z = clamp(cz + Math.sin(a) * r, -PLAY + 6, PLAY - 6);
      const s = 0.25 + this.rng() * 0.55;
      dummy.position.set(x, this.heightAt(x, z) + s * 0.3, z);
      dummy.rotation.set(this.rng() * 3, this.rng() * 3, this.rng() * 3);
      dummy.scale.set(s * (0.8 + this.rng() * 0.8), s * 0.7, s * (0.8 + this.rng() * 0.8));
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.castShadow = !!this.quality.shadows;
    inst.receiveShadow = true;
    this.root.add(inst);
  }
  });
}
