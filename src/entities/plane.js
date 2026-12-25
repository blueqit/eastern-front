// Aircraft: procedurally modelled Il-2 Sturmovik and Ju 87 Stuka with bombs and strafing runs.
import * as THREE from 'three';
import { TAU } from '../rng.js';
import { metalTexture } from '../textures.js';
import { PI, yawTo } from './common.js';

// ------------------------------------------------------------------ Aircraft
function planeMats(type) {
  const base = metalTexture(type === 'il2' ? [62, 74, 48] : [66, 72, 64], 0.45);
  return {
    body: new THREE.MeshStandardMaterial({ map: base, color: type === 'il2' ? 0x56663e : 0x5c6358, roughness: 0.55, metalness: 0.55 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x23261f, roughness: 0.6, metalness: 0.5 }),
    glass: new THREE.MeshStandardMaterial({ color: 0x7a98a8, roughness: 0.15, metalness: 0.7 }),
    accent: new THREE.MeshStandardMaterial({ color: 0xd4b23a, roughness: 0.6 }),
    prop: new THREE.MeshBasicMaterial({ color: 0x202020, transparent: true, opacity: 0.25, depthWrite: false }),
  };
}

function buildPlaneModel(type) {
  const m = planeMats(type);
  const g = new THREE.Group();
  const B = (mat, w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, rz);
    mesh.castShadow = true;
    g.add(mesh);
    return mesh;
  };
  // fuselage
  const fus = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.28, 7.2, 10), m.body);
  fus.rotation.x = PI / 2;
  fus.position.z = 0.2;
  g.add(fus);
  // nose
  const nose = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.5, 0.9, 10), m.dark);
  nose.rotation.x = PI / 2;
  nose.position.z = -3.5;
  g.add(nose);
  // wings
  B(m.body, 11.6, 0.16, 1.95, 0, -0.12, -0.3);
  B(m.body, 3.6, 0.12, 1.0, 0, 0.15, 3.15);
  B(m.body, 0.16, 1.5, 1.25, 0, 0.85, 3.2);
  // canopy
  B(m.glass, 0.62, 0.55, 1.7, 0, 0.52, -0.7);
  // tail wheel / skid
  B(m.dark, 0.12, 0.5, 0.12, 0, -0.5, 2.9);
  // prop
  const prop = new THREE.Group();
  prop.position.set(0, 0, -3.98);
  const hub = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.55, 8), m.accent);
  hub.rotation.x = -PI / 2;
  prop.add(hub);
  const blade = new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.22, 0.06), m.dark);
  prop.add(blade);
  const blade2 = blade.clone();
  blade2.rotation.z = PI / 2;
  prop.add(blade2);
  const disc = new THREE.Mesh(new THREE.CircleGeometry(1.62, 20), m.prop);
  disc.position.z = -0.06;
  prop.add(disc);
  g.add(prop);
  g.traverse((o) => {
    if (o.isMesh) o.frustumCulled = false;
  });
  if (type === 'stuka') {
    // inverted gull wing look: add angled wingtips
    B(m.body, 2.0, 0.12, 1.5, 3.4, -0.12, -0.5, 0, 0, -0.22);
    B(m.body, 2.0, 0.12, 1.5, -3.4, -0.12, -0.5, 0, 0, 0.22);
  }
  return { group: g, prop };
}

export class Plane {
  constructor(game, opts) {
    this.game = game;
    this.team = opts.team || 'soviet';
    this.type = opts.type || 'il2';
    this.isPlayer = false;
    this.alive = true;
    this.name = this.type === 'il2' ? 'Il-2 Sturmovik' : 'Ju 87 Stuka';
    const target = opts.target || [0, 0];
    const a = Math.random() * TAU;
    // pass direction biased across the map so the plane is visible
    const dx = Math.cos(a), dz = Math.sin(a);
    this.dirX = dx;
    this.dirZ = dz;
    this.alt = 52 + Math.random() * 8;
    this.speed = 40;
    this.start = new THREE.Vector3(target[0] - dx * 250, this.alt, target[1] - dz * 250);
    this.targetX = target[0];
    this.targetZ = target[1];
    this.dist = 0;
    this.total = 520;
    this.near = false;
    this.bombTimer = 0;
    this.bombsLeft = opts.bombs ?? 2;
    this.strafeT = 0;
    this.strafeLeft = this.type === 'il2' ? 14 : 0;
    this.loop = null;
    this.soundT = 0;
    this._p = new THREE.Vector3();
    const model = buildPlaneModel(this.type);
    this.root = model.group;
    this.prop = model.prop;
    this.root.position.copy(this.start);
    this.yaw = yawTo(dx, dz);
    this.root.rotation.y = this.yaw;
    game.world.root.add(this.root);
    this.handle = game.audio.createEngine('plane', this.start);
  }

  update(dt) {
    if (!this.alive) return;
    this.dist += this.speed * dt;
    if (this.dist > this.total) {
      this.remove();
      return;
    }
    const p = this._p;
    p.set(this.start.x + this.dirX * this.dist, this.alt - Math.sin(Math.min(1, this.dist / this.total) * PI) * 4, this.start.z + this.dirZ * this.dist);
    this.root.position.copy(p);
    this.root.rotation.z = Math.sin(this.dist * 0.02) * 0.12;
    this.prop.rotation.z += dt * 46;

    this.soundT -= dt;
    if (this.soundT <= 0) {
      this.soundT = 0.1;
      this.handle && this.handle.setPos(p);
    }
    // distance to target along path
    const tx = this.targetX - this.start.x, tz = this.targetZ - this.start.z;
    const along = tx * this.dirX + tz * this.dirZ;
    const near = this.dist > along - 16 && this.dist < along + 130;
    if (near) {
      this.near = true;
      if (this.bombsLeft > 0) {
        this.bombTimer -= dt;
        if (this.bombTimer <= 0 && this.dist < along + 60) {
          this.bombTimer = 0.5 + Math.random() * 0.4;
          this.bombsLeft--;
          this.game.spawnBomb(p, this.team, this.dirX, this.dirZ);
        }
      }
      if (this.strafeLeft > 0) {
        this.strafeT -= dt;
        if (this.strafeT <= 0) {
          this.strafeT = 0.11;
          this.strafeLeft--;
          this._strafe(p);
        }
      }
    }
  }

  _strafe(p) {
    const g = this.game;
    // aim near a ground target in front of the plane
    const ahead = 70 + Math.random() * 30;
    const ax = p.x + this.dirX * ahead + (Math.random() - 0.5) * 26;
    const az = p.z + this.dirZ * ahead + (Math.random() - 0.5) * 26;
    const ay = g.world.heightAt(ax, az) + 0.6 + Math.random() * 14;
    const dir = new THREE.Vector3(ax - p.x, ay - p.y, az - p.z).normalize();
    g.audio.shot('mg', p, false);
    g.fx.muzzle(p, dir, 1.3);
    g.fireRay({ origin: p.clone(), dir, range: 220, team: this.team, source: this, dmg: 9, headMult: 1.3, tracerColor: [1, 0.42, 0.3], shooterName: this.name });
  }

  remove() {
    this.alive = false;
    if (this.handle) {
      this.handle.stop();
      this.handle = null;
    }
    if (this.root.parent) this.root.parent.remove(this.root);
    this.root.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
    });
    this.game && this.game.onPlaneDone && this.game.onPlaneDone(this);
  }
}
