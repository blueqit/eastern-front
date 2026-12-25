// World props (vegetation, sandbags, crates, weather particles) as a World prototype mixin.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32, fbm, clamp, lerp, smoothstep } from './rng.js';
import {
  groundTexture, brickTexture, plasterTexture, woodTexture, roofTexture, concreteTexture,
  metalTexture, sandbagTexture, flagTexture, glowTexture,
} from './textures.js';

const PLAY = 186;

function makeTuftGeometry() {
  const pos = [];
  const nrm = [];
  const blades = 5;
  for (let i = 0; i < blades; i++) {
    const a = (i / blades) * Math.PI * 2 + 0.3;
    const tilt = 0.28 + (i % 2) * 0.22;
    const w = 0.045;
    const h = 0.34 + (i % 3) * 0.13;
    const dx = Math.cos(a), dz = Math.sin(a);
    const px = -dz * w, pz = dx * w;
    const tipX = dx * tilt * h, tipZ = dz * tilt * h;
    pos.push(-px, 0, -pz, px, 0, pz, tipX, h, tipZ);
    nrm.push(-dx, 0.5, -dz, -dx, 0.5, -dz, -dx, 0.5, -dz);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  return g;
}

function makePineGeometry() {
  const parts = [];
  const c1 = new THREE.ConeGeometry(1.15, 2.6, 7);
  c1.translate(0, 3.4, 0);
  const c2 = new THREE.ConeGeometry(0.88, 2.2, 7);
  c2.translate(0, 4.8, 0);
  const c3 = new THREE.ConeGeometry(0.58, 1.9, 7);
  c3.translate(0, 6.1, 0);
  parts.push(c1, c2, c3);
  return mergeGeometries(parts, false);
}

function makeBirchCrownGeometry() {
  const parts = [];
  const c1 = new THREE.IcosahedronGeometry(1.35, 1);
  c1.scale(1, 1.15, 1);
  c1.translate(0, 4.4, 0);
  const c2 = new THREE.IcosahedronGeometry(0.95, 1);
  c2.translate(0.75, 3.7, 0.25);
  const c3 = new THREE.IcosahedronGeometry(0.9, 1);
  c3.translate(-0.7, 3.85, -0.3);
  parts.push(c1, c2, c3);
  return mergeGeometries(parts, false);
}

export function installWorldProps(World) {
  Object.assign(World.prototype, {
  _buildVegetation() {
    const rng = this.rng;
    const biome = this.biome;
    const q = this.quality;
    const densityMap = { fields: 1, autumn: 0.95, winter: 0.85, steppe: 0.45, forest: 2.6, urban: 0.12 };
    const treeCount = Math.round(130 * (densityMap[biome] ?? 1) * (q.trees ?? 1));
    const treeSpots = [];
    let guard = 0;
    while (treeSpots.length < treeCount && guard++ < treeCount * 12) {
      const a = rng() * Math.PI * 2;
      const r = Math.sqrt(rng()) * (PLAY - 6);
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      if (!this._spotFree(x, z, 5.5)) continue;
      let nearRoad = false;
      for (const sp of this.flatSpots) {
        if (Math.hypot(x - sp.x, z - sp.z) < sp.r * 0.75) {
          nearRoad = true;
          break;
        }
      }
      if (nearRoad) continue;
      treeSpots.push({ x, z, pine: rng() < (biome === 'forest' ? 0.78 : biome === 'winter' ? 0.8 : 0.45), s: 0.75 + rng() * 0.65 });
    }
    const m = this._materials();
    const trunkMat = new THREE.MeshStandardMaterial({ color: biome === 'winter' ? 0x5c5148 : 0x4a3524, roughness: 0.95 });
    const pineMat = new THREE.MeshStandardMaterial({ color: biome === 'winter' ? 0x8fa08c : biome === 'autumn' ? 0x4a5a2c : 0x33502c, roughness: 0.95 });
    const birchMat = new THREE.MeshStandardMaterial({ color: biome === 'winter' ? 0xa8b0b4 : biome === 'autumn' ? 0xa8742c : biome === 'steppe' ? 0x8c8550 : 0x5a7a34, roughness: 0.95 });
    const trunks = [], pines = [], birches = [];
    for (const t of treeSpots) (t.pine ? pines : birches).push(t), trunks.push(t);
    const dummy = new THREE.Object3D();
    // trunks
    const trunkGeo = new THREE.CylinderGeometry(0.14, 0.26, 3.4, 6);
    trunkGeo.translate(0, 1.7, 0);
    const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, Math.max(1, trunks.length));
    trunks.forEach((t, i) => {
      dummy.position.set(t.x, this.heightAt(t.x, t.z) - 0.15, t.z);
      dummy.rotation.set(0, rng() * 6.28, (rng() - 0.5) * 0.08);
      dummy.scale.set(t.s, t.s, t.s);
      dummy.updateMatrix();
      trunkInst.setMatrixAt(i, dummy.matrix);
    });
    trunkInst.count = trunks.length;
    trunkInst.castShadow = !!q.shadows;
    trunkInst.receiveShadow = true;
    this.root.add(trunkInst);
    // pine crowns
    const pineGeo = makePineGeometry();
    const pineInst = new THREE.InstancedMesh(pineGeo, pineMat, Math.max(1, pines.length));
    const col = new THREE.Color();
    pines.forEach((t, i) => {
      dummy.position.set(t.x, this.heightAt(t.x, t.z), t.z);
      dummy.rotation.set(0, rng() * 6.28, 0);
      dummy.scale.set(t.s * (0.85 + rng() * 0.25), t.s * (0.9 + rng() * 0.3), t.s * (0.85 + rng() * 0.25));
      dummy.updateMatrix();
      pineInst.setMatrixAt(i, dummy.matrix);
      col.setHSL(0.28 + rng() * 0.06, 0.25 + rng() * 0.15, 0.2 + rng() * 0.1);
      if (biome === 'winter') col.setHSL(0.32, 0.12, 0.42 + rng() * 0.12);
      pineInst.setColorAt(i, col);
    });
    pineInst.count = pines.length;
    pineInst.castShadow = !!q.shadows;
    pineInst.receiveShadow = true;
    if (pineInst.instanceColor) pineInst.instanceColor.needsUpdate = true;
    pineMat.color.set(0xffffff);
    this.root.add(pineInst);
    // birch crowns
    const birchGeo = makeBirchCrownGeometry();
    const birchInst = new THREE.InstancedMesh(birchGeo, birchMat, Math.max(1, birches.length));
    birches.forEach((t, i) => {
      dummy.position.set(t.x, this.heightAt(t.x, t.z), t.z);
      dummy.rotation.set(0, rng() * 6.28, 0);
      dummy.scale.setScalar(t.s);
      dummy.updateMatrix();
      birchInst.setMatrixAt(i, dummy.matrix);
      col.setHSL(0.2 + rng() * 0.08, 0.3 + rng() * 0.15, 0.26 + rng() * 0.1);
      if (biome === 'winter') col.setHSL(0.3, 0.1, 0.5 + rng() * 0.12);
      birchInst.setColorAt(i, col);
    });
    birchInst.count = birches.length;
    birchInst.castShadow = !!q.shadows;
    birchInst.receiveShadow = true;
    if (birchInst.instanceColor) birchInst.instanceColor.needsUpdate = true;
    birchMat.color.set(0xffffff);
    this.root.add(birchInst);

    // rocks
    const rockCount = biome === 'steppe' ? 46 : 28;
    const rockGeo = new THREE.DodecahedronGeometry(1, 0);
    const rockMat = new THREE.MeshStandardMaterial({ color: biome === 'winter' ? 0x8a9098 : 0x6e6b64, roughness: 0.95 });
    const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
    for (let i = 0; i < rockCount; i++) {
      const a = rng() * Math.PI * 2;
      const r = 20 + Math.sqrt(rng()) * (PLAY - 30);
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      const s = 0.3 + rng() * 1.1;
      dummy.position.set(x, this.heightAt(x, z) + s * 0.25, z);
      dummy.rotation.set(rng() * 3, rng() * 3, rng() * 3);
      dummy.scale.set(s * (0.8 + rng()), s * (0.5 + rng() * 0.5), s * (0.8 + rng()));
      dummy.updateMatrix();
      rockInst.setMatrixAt(i, dummy.matrix);
    }
    rockInst.castShadow = !!q.shadows;
    rockInst.receiveShadow = true;
    this.root.add(rockInst);

    // grass
    const grassCount = Math.round((q.grass ?? 2500) * (biome === 'winter' ? 0.15 : biome === 'urban' ? 0.35 : 1));
    if (grassCount > 0) {
      const tuft = makeTuftGeometry();
      const grassMat = new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide });
      grassMat.onBeforeCompile = (shader) => {
        shader.uniforms.uTime = this.uTime;
        shader.vertexShader = 'uniform float uTime;\n' + shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           #ifdef USE_INSTANCING
             vec4 ipos = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
             float sw = sin(uTime * 1.9 + ipos.x * 0.22 + ipos.z * 0.31) + 0.5 * sin(uTime * 3.4 + ipos.z * 0.6);
             transformed.x += sw * position.y * 0.22;
             transformed.z += sw * position.y * 0.12;
           #endif`
        );
      };
      const grassInst = new THREE.InstancedMesh(tuft, grassMat, grassCount);
      const grassPalette = {
        fields: [0.3, 0.42, 0.16], autumn: [0.42, 0.36, 0.16], winter: [0.55, 0.58, 0.62], steppe: [0.5, 0.46, 0.24], forest: [0.2, 0.32, 0.13], urban: [0.3, 0.34, 0.2],
      }[biome] || [0.3, 0.42, 0.16];
      for (let i = 0; i < grassCount; i++) {
        const a = rng() * Math.PI * 2;
        const r = Math.sqrt(rng()) * 150;
        const x = Math.cos(a) * r, z = Math.sin(a) * r;
        dummy.position.set(x, this.heightAt(x, z) - 0.03, z);
        dummy.rotation.set(0, rng() * 6.28, 0);
        const s = (0.7 + rng() * 0.9) * (q.grassScale ?? 1.15);
        dummy.scale.set(s, s * (0.8 + rng() * 0.5), s);
        dummy.updateMatrix();
        grassInst.setMatrixAt(i, dummy.matrix);
        const v = 0.75 + rng() * 0.5;
        col.setRGB(grassPalette[0] * v, grassPalette[1] * v, grassPalette[2] * v);
        grassInst.setColorAt(i, col);
      }
      grassInst.receiveShadow = true;
      grassInst.castShadow = false;
      if (grassInst.instanceColor) grassInst.instanceColor.needsUpdate = true;
      this.root.add(grassInst);
      this.grassMat = grassMat;
    }
  },
  _addSandbagRow(cx, cz, axis, count, colliders = true) {
    const m = this._materials();
    const yaw = axis === 'x' ? 0 : Math.PI / 2;
    const segLen = 1.05;
    for (let i = 0; i < count; i++) {
      const off = (i - (count - 1) / 2) * segLen;
      const x = cx + (axis === 'x' ? off : 0);
      const z = cz + (axis === 'x' ? 0 : off);
      const gy = this.heightAt(x, z);
      for (let layer = 0; layer < 2; layer++) {
        const bag = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.42, 0.62), m.sandbag);
        bag.position.set(x + (layer ? 0.06 : 0), gy + 0.22 + layer * 0.4, z);
        bag.rotation.y = yaw + (this.rng() - 0.5) * 0.12;
        bag.castShadow = !!this.quality.shadows;
        bag.receiveShadow = true;
        this.root.add(bag);
      }
    }
    if (colliders) {
      const cw = axis === 'x' ? count * segLen : 0.7;
      const cd = axis === 'x' ? 0.7 : count * segLen;
      const gy = this.heightAt(cx, cz);
      this._addBoxCollider(cx, cz, cw, cd, gy, gy + 1.05, 'dirt');
    }
  },
  _addCrate(x, z, s = 0.9) {
    const m = this._materials();
    const gy = this.heightAt(x, z);
    const box = new THREE.Mesh(new THREE.BoxGeometry(s, s, s), m.wood);
    box.position.set(x, gy + s / 2, z);
    box.rotation.y = this.rng() * 1.5;
    box.castShadow = !!this.quality.shadows;
    box.receiveShadow = true;
    this.root.add(box);
    this._addBoxCollider(x, z, s, s, gy, gy + s, 'wood');
  },
  _buildProps() {
    const st = this.stage;
    const m = this._materials();
    // capture flags & rings for all objectives with capture data
    for (const o of st.objectives || []) {
      if (!o.pos) continue;
      const x = o.pos[0], z = o.pos[1];
      const gy = this.heightAt(x, z);
      const radius = o.radius || 12;
      // sandbag cover around zone
      const bags = 3 + Math.floor(this.rng() * 3);
      for (let i = 0; i < bags; i++) {
        const a = (i / bags) * Math.PI * 2 + this.rng() * 0.5;
        const bx = x + Math.cos(a) * (radius * 0.72);
        const bz = z + Math.sin(a) * (radius * 0.72);
        if (!this._spotFree(bx, bz, 1.5)) continue;
        this._addSandbagRow(bx, bz, Math.abs(Math.cos(a)) > Math.abs(Math.sin(a)) ? 'z' : 'x', 3);
      }
      for (let i = 0; i < 2; i++) {
        const a = this.rng() * 6.28;
        const cx2 = x + Math.cos(a) * (radius * 0.5), cz2 = z + Math.sin(a) * (radius * 0.5);
        if (this._spotFree(cx2, cz2, 2.2)) this._addCrate(cx2, cz2, 0.85 + this.rng() * 0.25);
      }
      // flag pole
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.08, 7.5, 6), m.metal);
      pole.position.set(x, gy + 3.75, z);
      pole.castShadow = true;
      this.root.add(pole);
      const clothGeo = new THREE.PlaneGeometry(2.4, 1.4, 12, 6);
      clothGeo.translate(1.2, 0, 0);
      const owner = o.initialOwner || 'soviet';
      const clothMat = new THREE.MeshStandardMaterial({ map: flagTexture(owner === 'player' ? 'axis' : 'soviet'), side: THREE.DoubleSide, roughness: 0.85 });
      const cloth = new THREE.Mesh(clothGeo, clothMat);
      cloth.position.set(x, gy + 6.5, z);
      cloth.castShadow = true;
      this.root.add(cloth);
      this.flags.set(o.id, {
        cloth, pole, owner, base: clothGeo.attributes.position.array.slice(), originX: x, originZ: z,
        baseX: x, baseY: gy + 6.5, baseZ: z, raise: 0, targetRaise: 1, clothMat,
      });
      // capture ring
      const ringMat = new THREE.MeshBasicMaterial({ color: 0xd8b04a, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
      const ring = new THREE.Mesh(new THREE.RingGeometry(radius - 0.5, radius, 56), ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(x, gy + 0.2, z);
      ring.visible = false;
      ring.renderOrder = 3;
      this.root.add(ring);
      this.rings.set(o.id, ring);
    }
    // trench-like sandbags and crates around player start for cover
    if (st.playerStart) {
      const [px, pz] = st.playerStart;
      for (let i = 0; i < 4; i++) {
        const a = this.rng() * Math.PI * 2;
        const bx = px + Math.cos(a) * (5 + this.rng() * 6), bz = pz + Math.sin(a) * (5 + this.rng() * 6);
        if (this._spotFree(bx, bz, 2)) this._addSandbagRow(bx, bz, this.rng() < 0.5 ? 'x' : 'z', 3);
      }
      this._addCrate(px + 2.2, pz + 1.6, 0.9);
      this._addCrate(px - 2.4, pz + 2.2, 0.8);
    }
    // scattered village props: haystacks / wells / dead trees
    for (const c of this.clusterCenters) {
      if (this.style === 'urban') continue;
      for (let i = 0; i < 3; i++) {
        const a = this.rng() * 6.28, r = 8 + this.rng() * 16;
        const x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r;
        if (!this._spotFree(x, z, 2.5)) continue;
        if (this.biome === 'fields' || this.biome === 'steppe' || this.biome === 'autumn') {
          const gy = this.heightAt(x, z);
          const hay = new THREE.Mesh(new THREE.ConeGeometry(1.3, 2.2, 9), new THREE.MeshStandardMaterial({ color: 0x9a8244, roughness: 0.95 }));
          hay.position.set(x, gy + 1.1, z);
          hay.castShadow = !!this.quality.shadows;
          this.root.add(hay);
        }
      }
    }
  },
  _initWeatherParticles() {
    // rain streaks
    const maxRain = Math.round(1100 * (this.quality.density ?? 1));
    this.rainCount = maxRain;
    this.rainPos = new Float32Array(maxRain * 6);
    this.rainDrops = [];
    for (let i = 0; i < maxRain; i++) {
      this.rainDrops.push({ x: (this.rng() - 0.5) * 64, y: this.rng() * 26, z: (this.rng() - 0.5) * 64, s: 0.7 + this.rng() * 0.6 });
    }
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.BufferAttribute(this.rainPos, 3));
    this.rainMat = new THREE.LineBasicMaterial({ color: 0xaebccc, transparent: true, opacity: 0.42, depthWrite: false });
    this.rain = new THREE.LineSegments(rg, this.rainMat);
    this.rain.frustumCulled = false;
    this.rain.visible = false;
    this.root.add(this.rain);

    // snow flakes
    const snowCount = Math.round(950 * (this.quality.density ?? 1));
    this.snowCount = snowCount;
    this.snowPos = new Float32Array(snowCount * 3);
    this.snowData = [];
    for (let i = 0; i < snowCount; i++) {
      this.snowData.push({ x: (this.rng() - 0.5) * 60, y: this.rng() * 24, z: (this.rng() - 0.5) * 60, ph: this.rng() * 6.28, s: 0.5 + this.rng() * 0.8 });
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(this.snowPos, 3));
    this.snowMat = new THREE.PointsMaterial({ color: 0xffffff, size: 0.16, map: glowTexture(), transparent: true, opacity: 0.9, depthWrite: false, sizeAttenuation: true });
    this.snow = new THREE.Points(sg, this.snowMat);
    this.snow.frustumCulled = false;
    this.snow.visible = false;
    this.root.add(this.snow);
  },
  _updateWeatherParticles(dt, camera) {
    const w = this.wx;
    const cx = camera.position.x, cy = camera.position.y, cz = camera.position.z;
    const windX = Math.cos(this._windAng || 0.6) * w.wind * 5.5;
    const windZ = Math.sin(this._windAng || 0.6) * w.wind * 5.5;
    const windAngleDrift = Math.sin(this.time * 0.05) * 0.4;
    this._windAng = 0.6 + windAngleDrift;

    // rain
    if (w.rain > 0.02) {
      this.rain.visible = true;
      const active = Math.min(this.rainCount, Math.round(this.rainCount * Math.min(1.25, w.rain)));
      const speed = 24;
      for (let i = 0; i < this.rainCount; i++) {
        const d = this.rainDrops[i];
        d.y -= speed * d.s * dt;
        d.x += windX * dt;
        d.z += windZ * dt;
        if (d.y < -4) {
          d.y = 18 + this.rng() * 8;
          d.x = (this.rng() - 0.5) * 64;
          d.z = (this.rng() - 0.5) * 64;
        }
        // wrap horizontally around camera
        if (d.x > 32) d.x -= 64;
        if (d.x < -32) d.x += 64;
        if (d.z > 32) d.z -= 64;
        if (d.z < -32) d.z += 64;
        const i6 = i * 6;
        if (i < active) {
          const px = cx + d.x, py = cy + d.y, pz = cz + d.z;
          this.rainPos[i6] = px;
          this.rainPos[i6 + 1] = py;
          this.rainPos[i6 + 2] = pz;
          this.rainPos[i6 + 3] = px - windX * 0.025;
          this.rainPos[i6 + 4] = py + 0.75 * d.s;
          this.rainPos[i6 + 5] = pz - windZ * 0.025;
        } else {
          this.rainPos[i6 + 1] = -9999;
          this.rainPos[i6 + 4] = -9999;
        }
      }
      this.rain.geometry.attributes.position.needsUpdate = true;
      this.rainMat.opacity = 0.28 + Math.min(0.3, w.rain * 0.22);
    } else {
      this.rain.visible = false;
    }

    // snow
    if (w.snow > 0.02) {
      this.snow.visible = true;
      const active = Math.min(this.snowCount, Math.round(this.snowCount * Math.min(1.6, w.snow)));
      const fall = 1.2 + w.snow * 0.8;
      for (let i = 0; i < active; i++) {
        const d = this.snowData[i];
        d.y -= fall * d.s * dt;
        d.x += (windX * 0.8 + Math.sin(this.time * 1.3 + d.ph) * 0.7) * dt;
        d.z += (windZ * 0.8 + Math.cos(this.time * 1.1 + d.ph) * 0.7) * dt;
        if (d.y < -3) {
          d.y = 16 + this.rng() * 8;
          d.x = (this.rng() - 0.5) * 60;
          d.z = (this.rng() - 0.5) * 60;
        }
        if (d.x > 30) d.x -= 60;
        if (d.x < -30) d.x += 60;
        if (d.z > 30) d.z -= 60;
        if (d.z < -30) d.z += 60;
        this.snowPos[i * 3] = cx + d.x;
        this.snowPos[i * 3 + 1] = cy + d.y - 3;
        this.snowPos[i * 3 + 2] = cz + d.z;
      }
      this.snow.geometry.attributes.position.needsUpdate = true;
      this.snow.geometry.setDrawRange(0, active);
      this.snowMat.opacity = 0.55 + Math.min(0.4, w.snow * 0.28);
      this.snowMat.size = 0.13 + w.snow * 0.05;
    } else {
      this.snow.visible = false;
    }
  }
  });
}
