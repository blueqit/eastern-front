// Visual effects: pooled GPU particles (smoke + additive glow), tracers, decals,
// shockwave rings and dynamic flash lights.
import * as THREE from 'three';
import { getTex } from './textures.js';

const VS = /* glsl */ `
attribute float aSize;
attribute float aAlpha;
attribute vec3 aColor;
varying float vAlpha;
varying vec3 vColor;
uniform float uScale;
void main() {
  vAlpha = aAlpha;
  vColor = aColor;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = clamp(aSize * uScale / max(-mv.z, 0.2), 1.0, 900.0);
  gl_Position = projectionMatrix * mv;
}`;

const FS = /* glsl */ `
uniform sampler2D uMap;
uniform float uOpacity;
varying float vAlpha;
varying vec3 vColor;
void main() {
  vec4 t = texture2D(uMap, gl_PointCoord);
  float a = t.a * vAlpha * uOpacity;
  if (a < 0.004) discard;
  gl_FragColor = vec4(vColor * t.rgb, a);
}`;

class ParticlePool {
  constructor(scene, capacity, additive, tex) {
    this.cap = capacity;
    this.parts = new Array(capacity).fill(null);
    this.head = 0;
    this.pos = new Float32Array(capacity * 3);
    this.col = new Float32Array(capacity * 3);
    this.size = new Float32Array(capacity);
    this.alpha = new Float32Array(capacity);
    for (let i = 0; i < capacity; i++) {
      this.pos[i * 3 + 1] = -9999;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(this.col, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1));
    this.geo = geo;
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uMap: { value: tex }, uScale: { value: 600 }, uOpacity: { value: 1 } },
      vertexShader: VS,
      fragmentShader: FS,
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 12 : 11;
    scene.add(this.points);
  }

  spawn(rec) {
    const i = this.head;
    this.head = (this.head + 1) % this.cap;
    this.parts[i] = rec;
    return i;
  }

  update(dt) {
    const parts = this.parts;
    for (let i = 0; i < this.cap; i++) {
      const p = parts[i];
      if (!p) continue;
      p.life -= dt;
      if (p.life <= 0) {
        parts[i] = null;
        this.alpha[i] = 0;
        continue;
      }
      p.vy += p.grav * dt;
      const drag = Math.exp(-p.drag * dt);
      p.vx *= drag;
      p.vy *= drag;
      p.vz *= drag;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const t = 1 - p.life / p.max;
      const e = 1 - (1 - t) * (1 - t);
      const i3 = i * 3;
      this.pos[i3] = p.x;
      this.pos[i3 + 1] = p.y;
      this.pos[i3 + 2] = p.z;
      this.col[i3] = p.r;
      this.col[i3 + 1] = p.g;
      this.col[i3 + 2] = p.b;
      this.size[i] = p.s0 + (p.s1 - p.s0) * e;
      let a = p.a0 * (1 - t);
      if (p.fadeIn > 0 && t < p.fadeIn) a = p.a0 * (t / p.fadeIn);
      this.alpha[i] = a;
    }
    const g = this.geo;
    g.attributes.position.needsUpdate = true;
    g.attributes.aColor.needsUpdate = true;
    g.attributes.aSize.needsUpdate = true;
    g.attributes.aAlpha.needsUpdate = true;
  }

  dispose() {
    this.points.parent && this.points.parent.remove(this.points);
    this.geo.dispose();
    this.mat.dispose();
  }
}

export class FX {
  constructor(scene, density = 1) {
    this.scene = scene;
    const d = Math.max(0.25, Math.min(1.25, density));
    this.smokePool = new ParticlePool(scene, Math.round(1300 * d), false, getTex('smoke'));
    this.glowPool = new ParticlePool(scene, Math.round(800 * d), true, getTex('glow'));
    this._v = new THREE.Vector3();
    this._rnd = Math.random;

    // tracers pool
    this.tracerMax = 72;
    this.tracers = [];
    this._tHead = 0;
    this.tPos = new Float32Array(this.tracerMax * 6);
    this.tCol = new Float32Array(this.tracerMax * 6);
    const tg = new THREE.BufferGeometry();
    tg.setAttribute('position', new THREE.BufferAttribute(this.tPos, 3));
    tg.setAttribute('color', new THREE.BufferAttribute(this.tCol, 3));
    this.tracerGeo = tg;
    this.tracerMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.tracerLines = new THREE.LineSegments(tg, this.tracerMat);
    this.tracerLines.frustumCulled = false;
    this.tracerLines.renderOrder = 13;
    scene.add(this.tracerLines);

    // decals
    this.decalMax = 64;
    this.decalIdx = 0;
    this.decalGeo = new THREE.PlaneGeometry(1, 1);
    this.decalMat = new THREE.MeshBasicMaterial({
      map: getTex('hole'),
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
      toneMapped: false,
    });
    this.decals = new THREE.InstancedMesh(this.decalGeo, this.decalMat, this.decalMax);
    this.decals.count = this.decalMax;
    this.decals.frustumCulled = false;
    this.decals.renderOrder = 2;
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < this.decalMax; i++) this.decals.setMatrixAt(i, zero);
    this._dm = new THREE.Matrix4();
    this._dq = new THREE.Quaternion();
    this._ds = new THREE.Vector3();
    this._dup = new THREE.Vector3(0, 0, 1);
    scene.add(this.decals);

    // rings (shockwaves)
    this.rings = [];
    const ringTex = getTex('ring');
    for (let i = 0; i < 6; i++) {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(1, 1),
        new THREE.MeshBasicMaterial({ map: ringTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, toneMapped: false })
      );
      m.rotation.x = -Math.PI / 2;
      m.visible = false;
      m.renderOrder = 10;
      scene.add(m);
      this.rings.push({ mesh: m, t: 0, dur: 0, size: 1, active: false });
    }

    // flash lights
    this.lights = [];
    for (let i = 0; i < 2; i++) {
      const l = new THREE.PointLight(0xffaa66, 0, 34, 2);
      l.visible = false;
      scene.add(l);
      this.lights.push({ light: l, t: 0, dur: 0.1, peak: 0 });
    }
    this._flashIdx = 0;
  }

  setScale(px) {
    this.smokePool.mat.uniforms.uScale.value = px;
    this.glowPool.mat.uniforms.uScale.value = px;
  }

  // ------------------------------------------------------------ primitives
  _spawnSmoke(x, y, z, o) {
    this.smokePool.spawn({
      x, y, z,
      vx: o.vx || 0, vy: o.vy || 0, vz: o.vz || 0,
      life: o.life, max: o.life,
      s0: o.s0, s1: o.s1,
      a0: o.a0, grav: o.grav || 0, drag: o.drag ?? 1,
      r: o.r, g: o.g, b: o.b,
      fadeIn: o.fadeIn || 0,
    });
  }

  _spawnGlow(x, y, z, o) {
    this.glowPool.spawn({
      x, y, z,
      vx: o.vx || 0, vy: o.vy || 0, vz: o.vz || 0,
      life: o.life, max: o.life,
      s0: o.s0, s1: o.s1,
      a0: o.a0, grav: o.grav || 0, drag: o.drag ?? 0.6,
      r: o.r, g: o.g, b: o.b,
      fadeIn: o.fadeIn || 0,
    });
  }

  puff(pos, o = {}) {
    const count = o.count ?? 4;
    const col = o.color || [0.5, 0.48, 0.44];
    const size = o.size || [0.3, 1.6];
    const life = o.life || [0.6, 1.6];
    const speed = o.speed ?? 1.2;
    const up = o.up ?? 0.8;
    const spread = o.spread ?? 1;
    const countN = Math.max(1, Math.round(count));
    for (let i = 0; i < countN; i++) {
      const a = this._rnd() * Math.PI * 2;
      const el = (this._rnd() - 0.5) * Math.PI * 0.6;
      const sp = speed * (0.3 + this._rnd());
      this._spawnSmoke(
        pos.x + (this._rnd() - 0.5) * spread * 0.5,
        pos.y + (this._rnd() - 0.5) * spread * 0.4,
        pos.z + (this._rnd() - 0.5) * spread * 0.5,
        {
          vx: Math.cos(a) * Math.cos(el) * sp + (o.vx || 0),
          vy: Math.sin(el) * sp + up * (0.4 + this._rnd()) + (o.vy || 0),
          vz: Math.sin(a) * Math.cos(el) * sp + (o.vz || 0),
          life: life[0] + this._rnd() * (life[1] - life[0]),
          s0: size[0] * (0.7 + this._rnd() * 0.5),
          s1: size[1] * (0.7 + this._rnd() * 0.6),
          a0: (o.alpha ?? 0.5) * (0.7 + this._rnd() * 0.5),
          grav: o.grav ?? 0.25,
          drag: o.drag ?? 1.1,
          r: col[0] * (0.9 + this._rnd() * 0.2),
          g: col[1] * (0.9 + this._rnd() * 0.2),
          b: col[2] * (0.9 + this._rnd() * 0.2),
          fadeIn: o.fadeIn ?? 0.12,
        }
      );
    }
  }

  sparks(pos, o = {}) {
    const count = o.count ?? 8;
    const col = o.color || [1.0, 0.72, 0.3];
    const speed = o.speed ?? 7;
    const dir = o.dir;
    for (let i = 0; i < count; i++) {
      let vx = (this._rnd() - 0.5) * 2;
      let vy = (this._rnd() - 0.2) * 1.6;
      let vz = (this._rnd() - 0.5) * 2;
      const l = Math.hypot(vx, vy, vz) || 1;
      vx /= l; vy /= l; vz /= l;
      if (dir) {
        vx = vx * 0.6 + dir.x * 0.7;
        vy = vy * 0.6 + dir.y * 0.7;
        vz = vz * 0.6 + dir.z * 0.7;
      }
      const sp = speed * (0.35 + this._rnd());
      this._spawnGlow(pos.x, pos.y, pos.z, {
        vx: vx * sp,
        vy: vy * sp + 1,
        vz: vz * sp,
        life: 0.25 + this._rnd() * 0.45,
        s0: 0.06 + this._rnd() * 0.05,
        s1: 0.015,
        a0: 0.95,
        grav: -11,
        drag: 0.8,
        r: col[0], g: col[1] * (0.8 + this._rnd() * 0.2), b: col[2],
      });
    }
  }

  // ------------------------------------------------------------ high level
  muzzle(pos, dir, scale = 1) {
    for (let i = 0; i < 2; i++) {
      this._spawnGlow(pos.x + dir.x * 0.25, pos.y + dir.y * 0.25, pos.z + dir.z * 0.25, {
        vx: dir.x * (5 + this._rnd() * 6), vy: dir.y * 5 + 0.5, vz: dir.z * (5 + this._rnd() * 6),
        life: 0.05 + this._rnd() * 0.03,
        s0: 0.45 * scale, s1: 0.95 * scale, a0: 1.0,
        r: 1.0, g: 0.62 + this._rnd() * 0.2, b: 0.22, drag: 2,
      });
    }
    this.puff(pos, { count: 1, color: [0.62, 0.6, 0.56], size: [0.18 * scale, 1.3 * scale], life: [0.5, 1.2], speed: 0.6, up: 0.4, alpha: 0.2, vx: dir.x * 1.2, vz: dir.z * 1.2 });
    this.flash(pos, [1, 0.66, 0.32], 26 * scale, 0.055);
  }

  flash(pos, color, intensity, dur = 0.08) {
    const l = this.lights[this._flashIdx++ % this.lights.length];
    l.light.position.set(pos.x, pos.y + 0.2, pos.z);
    l.light.color.setRGB(color[0], color[1], color[2]);
    l.light.intensity = intensity;
    l.light.visible = true;
    l.t = 0;
    l.dur = dur;
    l.peak = intensity;
  }

  tracer(from, to, color = [1.0, 0.78, 0.42]) {
    const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z;
    const len = Math.hypot(dx, dy, dz);
    if (len < 1.5) return;
    const i = this._tHead;
    this._tHead = (this._tHead + 1) % this.tracerMax;
    this.tracers[i] = {
      ax: from.x, ay: from.y, az: from.z,
      bx: to.x, by: to.y, bz: to.z,
      dx, dy, dz, len,
      t: 0,
      speed: 340 + this._rnd() * 60,
      color,
      active: true,
    };
  }

  decal(point, normal, scale = 1) {
    const i = this.decalIdx;
    this.decalIdx = (this.decalIdx + 1) % this.decalMax;
    this._dm.lookAt(new THREE.Vector3(point.x, point.y, point.z), new THREE.Vector3(point.x + normal.x, point.y + normal.y, point.z + normal.z), this._dup);
    this._dq.setFromRotationMatrix(this._dm);
    const rz = new THREE.Quaternion().setFromAxisAngle(this._dup, this._rnd() * Math.PI * 2);
    this._dq.multiply(rz);
    const s = (0.11 + this._rnd() * 0.08) * scale;
    this._ds.set(s, s, s);
    this._v.set(point.x + normal.x * 0.025, point.y + normal.y * 0.025, point.z + normal.z * 0.025);
    this._dm.compose(this._v, this._dq, this._ds);
    this.decals.setMatrixAt(i, this._dm);
    this.decals.instanceMatrix.needsUpdate = true;
  }

  impact(point, normal, surface = 'dirt') {
    const p = point;
    const n = normal;
    if (surface === 'metal') {
      this.sparks(p, { count: 7, speed: 5, dir: n });
      this.puff(p, { count: 1, color: [0.34, 0.34, 0.34], size: [0.1, 0.7], life: [0.3, 0.7], speed: 0.8, alpha: 0.35 });
    } else if (surface === 'flesh') {
      this.puff(p, { count: 3, color: [0.3, 0.02, 0.02], size: [0.08, 0.55], life: [0.25, 0.6], speed: 1.4, up: 0.2, alpha: 0.7, vx: -n.x * 2, vy: 0.4, vz: -n.z * 2 });
    } else if (surface === 'water') {
      this.puff(p, { count: 2, color: [0.78, 0.84, 0.9], size: [0.12, 0.9], life: [0.35, 0.8], speed: 1.6, up: 2.4, alpha: 0.6, grav: 3 });
    } else {
      const col = surface === 'snow' ? [0.88, 0.9, 0.94] : surface === 'wood' ? [0.42, 0.33, 0.2] : surface === 'concrete' ? [0.62, 0.6, 0.56] : surface === 'brick' ? [0.56, 0.36, 0.26] : [0.46, 0.4, 0.3];
      this.puff(p, { count: 3, color: col, size: [0.1, 0.95], life: [0.35, 1.0], speed: 1.3, up: 0.5, alpha: 0.55, vx: n.x * 1.6, vy: 0.5, vz: n.z * 1.6 });
      if (surface !== 'snow') this.sparks(p, { count: 2, speed: 3.5, color: [1, 0.8, 0.5], dir: n });
    }
    if (surface !== 'flesh' && surface !== 'water') this.decal(p, n, surface === 'metal' ? 0.7 : 1);
  }

  blood(point, dir) {
    this.puff(point, { count: 4, color: [0.32, 0.02, 0.02], size: [0.1, 0.7], life: [0.3, 0.7], speed: 1.8, up: 0.3, alpha: 0.75, vx: (dir?.x || 0) * 3, vy: 0.3, vz: (dir?.z || 0) * 3, drag: 2.4, grav: -3 });
  }

  ring(pos, radius = 5, color = [1, 0.6, 0.25], dur = 0.55) {
    const r = this.rings.find((x) => !x.active) || this.rings[0];
    r.active = true;
    r.t = 0;
    r.dur = dur;
    r.size = radius;
    r.mesh.position.set(pos.x, pos.y + 0.12, pos.z);
    r.mesh.material.color.setRGB(color[0], color[1], color[2]);
    r.mesh.visible = true;
    r.mesh.scale.set(0.5, 0.5, 1);
  }

  explosion(pos, scale = 1) {
    const p = pos;
    // fireball core
    for (let i = 0; i < Math.round(10 * scale); i++) {
      const a = this._rnd() * Math.PI * 2;
      const rad = this._rnd() * 1.1 * scale;
      this._spawnGlow(p.x + Math.cos(a) * rad * 0.5, p.y + 0.3 + this._rnd() * 0.8, p.z + Math.sin(a) * rad * 0.5, {
        vx: Math.cos(a) * (1.5 + this._rnd() * 3) * scale,
        vy: 1.5 + this._rnd() * 4 * scale,
        vz: Math.sin(a) * (1.5 + this._rnd() * 3) * scale,
        life: 0.22 + this._rnd() * 0.35,
        s0: (1.4 + this._rnd()) * scale,
        s1: (2.8 + this._rnd() * 2) * scale,
        a0: 0.95,
        grav: 1.5,
        drag: 1.6,
        r: 1.0, g: 0.48 + this._rnd() * 0.25, b: 0.12,
      });
    }
    this.sparks(p, { count: Math.round(16 * scale), speed: 15 * scale, color: [1, 0.7, 0.28] });
    this.puff(p, { count: Math.round(14 * scale), color: [0.15, 0.14, 0.13], size: [1.0 * scale, 5.2 * scale], life: [1.8, 4.0], speed: 3.2 * scale, up: 2.6, alpha: 0.62, grav: 0.35, drag: 0.9, fadeIn: 0.08 });
    this.puff(p, { count: Math.round(6 * scale), color: [0.3, 0.27, 0.24], size: [0.5 * scale, 2.2 * scale], life: [0.6, 1.5], speed: 6 * scale, up: 0.7, alpha: 0.5, grav: 0.2, drag: 1.6 });
    this.ring(p, 7 * scale, [1, 0.62, 0.3], 0.5);
    this.flash(p, [1, 0.6, 0.3], 70 * scale, 0.3);
  }

  // ------------------------------------------------------------ update
  update(dt, camera, viewportH) {
    if (camera) {
      const fov = camera.fov * Math.PI / 180;
      const px = viewportH / (2 * Math.tan(fov / 2));
      this.setScale(px);
    }
    this.smokePool.update(dt);
    this.glowPool.update(dt);

    // tracers
    let dirty = false;
    for (let i = 0; i < this.tracerMax; i++) {
      const t = this.tracers[i];
      const i6 = i * 6;
      if (!t || !t.active) {
        if (this.tCol[i6] !== 0 || this.tPos[i6] !== 0) {
          this.tPos[i6] = 0; this.tPos[i6 + 1] = -9999; this.tPos[i6 + 2] = 0;
          this.tPos[i6 + 3] = 0; this.tPos[i6 + 4] = -9999; this.tPos[i6 + 5] = 0;
          this.tCol[i6] = this.tCol[i6 + 1] = this.tCol[i6 + 2] = 0;
          this.tCol[i6 + 3] = this.tCol[i6 + 4] = this.tCol[i6 + 5] = 0;
          dirty = true;
        }
        continue;
      }
      t.t += t.speed * dt;
      const pr = t.t / t.len;
      if (pr >= 1.02) {
        t.active = false;
        this.tracers[i] = null;
        continue;
      }
      const hp = Math.min(1, pr);
      const tailP = Math.max(0, hp - (2.5 / t.len + 0.015));
      const hx = t.ax + t.dx * hp, hy = t.ay + t.dy * hp + 0.02, hz = t.az + t.dz * hp;
      const tx = t.ax + t.dx * tailP, ty = t.ay + t.dy * tailP, tz = t.az + t.dz * tailP;
      this.tPos[i6] = tx; this.tPos[i6 + 1] = ty; this.tPos[i6 + 2] = tz;
      this.tPos[i6 + 3] = hx; this.tPos[i6 + 4] = hy; this.tPos[i6 + 5] = hz;
      const c = t.color;
      this.tCol[i6] = c[0] * 0.25; this.tCol[i6 + 1] = c[1] * 0.25; this.tCol[i6 + 2] = c[2] * 0.25;
      this.tCol[i6 + 3] = c[0]; this.tCol[i6 + 4] = c[1]; this.tCol[i6 + 5] = c[2];
      dirty = true;
    }
    if (dirty) {
      this.tracerGeo.attributes.position.needsUpdate = true;
      this.tracerGeo.attributes.color.needsUpdate = true;
    }

    // rings
    for (const r of this.rings) {
      if (!r.active) continue;
      r.t += dt;
      const k = Math.min(1, r.t / r.dur);
      const s = 0.5 + (r.size * 2 - 0.5) * (1 - Math.pow(1 - k, 2.2));
      r.mesh.scale.set(s, s, 1);
      r.mesh.material.opacity = (1 - k) * 0.85;
      if (k >= 1) {
        r.active = false;
        r.mesh.visible = false;
      }
    }

    // lights
    for (const l of this.lights) {
      if (!l.light.visible) continue;
      l.t += dt;
      const k = Math.min(1, l.t / l.dur);
      l.light.intensity = l.peak * Math.pow(1 - k, 2);
      if (k >= 1) {
        l.light.visible = false;
        l.light.intensity = 0;
      }
    }
  }

  dispose() {
    this.smokePool.dispose();
    this.glowPool.dispose();
    this.scene.remove(this.tracerLines);
    this.tracerGeo.dispose();
    this.tracerMat.dispose();
    this.scene.remove(this.decals);
    this.decalGeo.dispose();
    this.decalMat.dispose();
    for (const r of this.rings) {
      this.scene.remove(r.mesh);
      r.mesh.geometry.dispose();
      r.mesh.material.dispose();
    }
    for (const l of this.lights) this.scene.remove(l.light);
  }
}
