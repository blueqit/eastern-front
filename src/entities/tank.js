// Tank: procedurally modelled T-34 / Panzer IV with movement, turret aiming and guns.
import * as THREE from 'three';
import { clamp, angleLerp, damp, TAU } from '../rng.js';
import { metalTexture } from '../textures.js';
import { PI, raySphere, yawTo } from './common.js';

// ------------------------------------------------------------------ Tank
const tankCache = {};
function tankMats(type) {
  if (tankCache[type]) return tankCache[type];
  const green = type === 't34' ? 0x4c5a3a : 0x555a55;
  const base = metalTexture(type === 't34' ? [62, 76, 48] : [74, 78, 74], 0.55);
  const dark = metalTexture([34, 36, 34], 0.6);
  const out = {
    hull: new THREE.MeshStandardMaterial({ map: base, color: green, roughness: 0.66, metalness: 0.5 }),
    dark: new THREE.MeshStandardMaterial({ map: dark, color: 0x5a5c58, roughness: 0.75, metalness: 0.5 }),
    track: new THREE.MeshStandardMaterial({ map: dark, color: 0x2c2c2a, roughness: 0.9, metalness: 0.3 }),
    wheel: new THREE.MeshStandardMaterial({ map: dark, color: 0x4a4c46, roughness: 0.7, metalness: 0.4 }),
    accent: new THREE.MeshStandardMaterial({ color: 0x8a2a20, roughness: 0.8 }),
  };
  tankCache[type] = out;
  return out;
}

function buildTankModel(type, team) {
  const m = tankMats(type);
  const group = new THREE.Group();
  group.rotation.order = 'YXZ';
  const B = (mat, w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, rz);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };
  // lower & upper hull
  B(m.hull, 2.2, 0.72, 4.5, 0, 0.82, 0);
  B(m.hull, 2.62, 0.5, 4.1, 0, 1.36, 0.1);
  // sloped glacis
  B(m.hull, 2.6, 0.1, 1.35, 0, 1.42, -2.05, -0.55);
  // rear plate
  B(m.hull, 2.5, 0.7, 0.25, 0, 1.1, 2.25, 0.2);
  // fenders
  B(m.hull, 0.62, 0.07, 4.75, 1.32, 1.12, 0);
  B(m.hull, 0.62, 0.07, 4.75, -1.32, 1.12, 0);
  // tracks
  B(m.track, 0.5, 0.9, 4.7, 1.32, 0.6, 0);
  B(m.track, 0.5, 0.9, 4.7, -1.32, 0.6, 0);
  // road wheels
  const wheelGeo = new THREE.CylinderGeometry(0.4, 0.4, 0.56, 12);
  wheelGeo.rotateZ(PI / 2);
  for (const sx of [1.32, -1.32]) {
    for (let i = 0; i < 5; i++) {
      const w = new THREE.Mesh(wheelGeo, m.wheel);
      w.position.set(sx, 0.44, -1.72 + i * 0.86);
      w.castShadow = true;
      group.add(w);
    }
  }
  // turret
  const turret = new THREE.Group();
  turret.position.set(0, 1.78, -0.2);
  group.add(turret);
  const TB = (mat, w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, rz);
    mesh.castShadow = true;
    turret.add(mesh);
    return mesh;
  };
  if (type === 't34') {
    TB(m.hull, 1.75, 0.62, 2.0, 0, 0.36, -0.2, 0, 0, 0);
    TB(m.hull, 1.3, 0.3, 1.4, 0, 0.78, -0.25);
    // rounded turret sides
    TB(m.hull, 1.1, 0.55, 0.5, 0, 0.42, -1.15, 0.35, 0, 0);
  } else {
    TB(m.hull, 1.8, 0.72, 1.9, 0, 0.42, -0.1);
    TB(m.hull, 1.3, 0.2, 1.4, 0, 0.85, -0.15);
    // stowage box
    TB(m.dark, 0.9, 0.34, 0.6, 0, 0.5, 1.05);
  }
  // hatch
  const hatch = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.36, 0.12, 10), m.dark);
  hatch.position.set(0, 0.9, type === 't34' ? -0.1 : 0.1);
  turret.add(hatch);
  // gun
  const gun = new THREE.Group();
  gun.position.set(0, 0.38, type === 't34' ? -1.2 : -1.05);
  turret.add(gun);
  const mantlet = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.5, 0.35), m.hull);
  mantlet.position.z = -0.05;
  mantlet.castShadow = true;
  gun.add(mantlet);
  const barrelLen = type === 't34' ? 3.2 : 2.9;
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.095, barrelLen, 10), m.hull);
  barrel.rotation.x = PI / 2;
  barrel.position.z = -barrelLen / 2 - 0.15;
  barrel.castShadow = true;
  gun.add(barrel);
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0, -barrelLen - 0.2);
  gun.add(muzzle);
  // team marking
  const mark = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.3, 0.04), m.accent);
  mark.position.set(0, 0.45, type === 't34' ? 1.02 : 0.86);
  if (team === 'axis') mark.material = new THREE.MeshStandardMaterial({ color: 0xd8d4c4, roughness: 0.8 });
  turret.add(mark);
  return { group, turret, gun, muzzle };
}

export class Tank {
  constructor(game, opts) {
    this.game = game;
    this.team = opts.team || 'soviet';
    this.type = opts.type || (this.team === 'soviet' ? 't34' : 'panzer4');
    this.isTank = true;
    this.isPlayer = false;
    this.alive = true;
    this.name = this.team === 'soviet' ? 'T-34' : 'Panzer IV';
    this.hp = opts.hp ?? (this.team === 'soviet' ? 520 : 680);
    this.maxHp = this.hp;
    this.pos = new THREE.Vector3(opts.x, game.world.heightAt(opts.x, opts.z), opts.z);
    this.yaw = opts.yaw ?? 0;
    this.speed = 0;
    this.desiredSpeed = 2.6;
    this.waypoints = opts.waypoints ? opts.waypoints.map((w) => new THREE.Vector3(w[0], 0, w[1])) : [];
    this.wpIndex = 0;
    this.turretYaw = 0;
    this.fireCd = 2.5 + Math.random() * 2.5;
    this.mgCd = 1.5 + Math.random() * 2;
    this.target = null;
    this.targetCheck = 0;
    this.losOK = false;
    this.stuckT = 0;
    this.deadT = 0;
    this.smokeT = 0;
    this._muzzleW = new THREE.Vector3();
    this._aimV = new THREE.Vector3();
    this.engineSoundT = 0;
    this.hostile = this.team !== 'axis';
    const model = buildTankModel(this.type, this.team);
    this.root = model.group;
    this.turret = model.turret;
    this.muzzle = model.muzzle;
    this.gun = model.gun;
    this.root.position.copy(this.pos);
    this.root.rotation.y = this.yaw;
    game.world.root.add(this.root);
    this.engineHandle = game.audio.createEngine('tank', this.pos);
    this.markDeadTimer = 0;
  }

  get aimPoint() {
    return { x: this.pos.x, y: this.pos.y + 1.2, z: this.pos.z };
  }

  hitTest(origin, dir, maxDist) {
    if (!this.alive) return null;
    const p = this.pos;
    const hull = raySphere(origin, dir, { x: p.x, y: p.y + 1.2, z: p.z }, 2.35);
    const turret = raySphere(origin, dir, { x: p.x, y: p.y + 2.2, z: p.z }, 1.2);
    let best = Infinity;
    if (hull > 0 && hull < best) best = hull;
    if (turret > 0 && turret < best) best = turret;
    if (best === Infinity || best > maxDist) return null;
    return { dist: best, point: new THREE.Vector3(origin.x + dir.x * best, origin.y + dir.y * best, origin.z + dir.z * best), tank: true };
  }

  takeDamage(amount, fromPlayer = false) {
    if (!this.alive) return;
    this.hp -= amount;
    const p = new THREE.Vector3(this.pos.x, this.pos.y + 1.4, this.pos.z);
    this.game.fx.sparks(p, { count: Math.min(14, 3 + amount * 0.03), speed: 8, color: [1, 0.72, 0.3] });
    this.game.audio.impact('metal', p);
    if (fromPlayer && this.team === 'soviet') {
      // aggress: if it has no target, move toward player
      if (!this.target) this.targetCheck = 0;
    }
    if (this.hp <= 0) this.die(fromPlayer);
  }

  die(fromPlayer) {
    if (!this.alive) return;
    this.alive = false;
    this.deadT = 0;
    const p = new THREE.Vector3(this.pos.x, this.pos.y + 1.3, this.pos.z);
    this.game.fx.explosion(p, 2.3);
    this.game.fx.ring(p, 14, [1, 0.5, 0.2], 0.8);
    this.game.audio.explosion(p, 2.2);
    this.game.shake(1.0, p);
    // turret pops slightly and hull blackens
    this.turret.position.y += 0.22;
    this.turret.rotation.z = 0.12;
    this.gun.rotation.x = 0.25;
    this.root.traverse((o) => {
      if (o.isMesh && o.material && o.material.color && o.material !== undefined) {
        if (!o.userData.blackened) {
          o.material = o.material.clone();
          o.material.color.multiplyScalar(0.22);
          o.userData.blackened = true;
        }
      }
    });
    if (this.engineHandle) {
      this.engineHandle.stop();
      this.engineHandle = null;
    }
    // explosion hurts nearby infantry & the player
    this.game.damageArea(p, 9, 150, this.team, { headMult: 1, fromPlayer, source: 'explosion' });
    this.game.onTankKilled(this, fromPlayer);
  }

  _pickTarget() {
    const g = this.game;
    let best = null, bestD = Infinity;
    if (this.team === 'soviet') {
      if (g.player.alive) {
        const d = Math.hypot(g.player.pos.x - this.pos.x, g.player.pos.z - this.pos.z);
        if (d < 105) { best = g.player; bestD = d; }
      }
      for (const a of g.allies) {
        if (!a.alive) continue;
        const d = Math.hypot(a.pos.x - this.pos.x, a.pos.z - this.pos.z);
        if (d < 80 && d < bestD - 25) { best = a; bestD = d; }
      }
      // prefer player unless ally is much closer
    } else {
      for (const e of g.enemies) {
        if (!e.alive) continue;
        const d = Math.hypot(e.pos.x - this.pos.x, e.pos.z - this.pos.z);
        if (d < bestD) { best = e; bestD = d; }
      }
    }
    this.target = best;
    this.losOK = false;
    if (best) {
      const eye = { x: this.pos.x, y: this.pos.y + 2.4, z: this.pos.z };
      const tp = { x: best.pos.x, y: best.pos.y + 1.2, z: best.pos.z };
      const dx = tp.x - eye.x, dy = tp.y - eye.y, dz = tp.z - eye.z;
      const dist = Math.hypot(dx, dy, dz);
      const dir = new THREE.Vector3(dx / dist, dy / dist, dz / dist);
      const hit = this.game.world.raycast(eye, dir, dist);
      this.losOK = !hit || hit.dist >= dist - 1;
    }
  }

  update(dt) {
    if (!this.alive) {
      this.deadT += dt;
      // burning wreck
      this.smokeT -= dt;
      if (this.smokeT <= 0 && this.deadT < 60) {
        this.smokeT = 0.22 + Math.random() * 0.2;
        const p = new THREE.Vector3(this.pos.x + (Math.random() - 0.5) * 1.2, this.pos.y + 2.0, this.pos.z + (Math.random() - 0.5) * 1.2);
        this.game.fx.puff(p, { count: 1, color: [0.12, 0.11, 0.1], size: [1.2, 5.5], life: [2.6, 5.0], speed: 0.9, up: 3.2, alpha: 0.55, grav: 0.6, drag: 0.7 });
        if (Math.random() < 0.5) this.game.fx.sparks(p, { count: 1, speed: 2.5, color: [1, 0.5, 0.18] });
      }
      return;
    }
    const g = this.game;
    const world = g.world;
    this.targetCheck -= dt;
    if (this.targetCheck <= 0) {
      this.targetCheck = 0.5 + Math.random() * 0.3;
      this._pickTarget();
    }

    // movement target
    let moveTo = null;
    if (this.waypoints.length) {
      const wp = this.waypoints[this.wpIndex];
      if (wp) {
        const d = Math.hypot(wp.x - this.pos.x, wp.z - this.pos.z);
        if (d < 8) {
          this.wpIndex = (this.wpIndex + 1) % this.waypoints.length;
        } else {
          moveTo = wp;
        }
      }
    }
    if (!moveTo && this.team === 'soviet' && g.player.alive) {
      const d = Math.hypot(g.player.pos.x - this.pos.x, g.player.pos.z - this.pos.z);
      if (d < 120 && d > 26) moveTo = g.player.pos;
    }
    let wantSpeed = 0;
    let headingYaw = this.yaw;
    let dirX = 0, dirZ = 0;
    if (moveTo) {
      const dx = moveTo.x - this.pos.x, dz = moveTo.z - this.pos.z;
      const d = Math.hypot(dx, dz) || 1;
      dirX = dx / d;
      dirZ = dz / d;
      headingYaw = yawTo(dirX, dirZ);
      this.yaw = angleLerp(this.yaw, headingYaw, 1 - Math.exp(-1.4 * dt));
      const align = Math.cos(this.yaw - headingYaw);
      wantSpeed = align > 0.35 ? this.desiredSpeed : 0.4;
    }
    this.speed = damp(this.speed, wantSpeed, 1.6, dt);
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
    const prevX = this.pos.x, prevZ = this.pos.z;
    this.pos.x += fx * this.speed * dt;
    this.pos.z += fz * this.speed * dt;
    // avoid buildings crudely
    const pushed = world.collide(this.pos, 2.2, this.pos.y + 0.3, this.pos.y + 3.0);
    if (Math.abs(this.pos.x) > 172) this.pos.x = clamp(this.pos.x, -172, 172);
    if (Math.abs(this.pos.z) > 172) this.pos.z = clamp(this.pos.z, -172, 172);
    const moved = Math.hypot(this.pos.x - prevX, this.pos.z - prevZ);
    if (wantSpeed > 0.8 && moved / Math.max(dt, 1e-3) < 0.3) {
      this.stuckT += dt;
      if (this.stuckT > 1.2) {
        this.stuckT = 0;
        this.wpIndex = (this.wpIndex + 1) % Math.max(1, this.waypoints.length);
        // nudge sideways
        this.yaw += 0.6 * (Math.random() < 0.5 ? 1 : -1);
      }
    } else this.stuckT = 0;
    const gy = world.heightAt(this.pos.x, this.pos.z);
    const hF = world.heightAt(this.pos.x + fx * 2.2, this.pos.z + fz * 2.2);
    const hB = world.heightAt(this.pos.x - fx * 2.2, this.pos.z - fz * 2.2);
    const pitch = Math.atan2(hF - hB, 4.4);
    this.pos.y = damp(this.pos.y, gy, 8, dt);
    this.root.position.copy(this.pos);
    this.root.rotation.y = this.yaw;
    this.root.rotation.x = damp(this.root.rotation.x, pitch, 5, dt);

    // engine audio
    this.engineSoundT -= dt;
    if (this.engineSoundT <= 0 && this.engineHandle) {
      this.engineSoundT = 0.12;
      this.engineHandle.setPos(this.pos);
    }

    // turret aiming
    const tgt = this.target && this.target.alive ? this.target : null;
    if (tgt) {
      const dx = tgt.pos.x - this.pos.x, dz = tgt.pos.z - this.pos.z;
      const worldYaw = yawTo(dx, dz);
      let rel = worldYaw - this.yaw;
      while (rel > PI) rel -= TAU;
      while (rel < -PI) rel += TAU;
      const applied = this.turret.rotation.y;
      let diff = rel - applied;
      while (diff > PI) diff -= TAU;
      while (diff < -PI) diff += TAU;
      this.turret.rotation.y += clamp(diff, -1.1 * dt, 1.1 * dt);
      this.turretYaw = this.turret.rotation.y;
      const dist = Math.hypot(dx, dz, tgt.pos.y - this.pos.y);
      this.fireCd -= dt;
      this.mgCd -= dt;
      if (this.losOK && dist < 95 && Math.abs(diff) < 0.16 && this.fireCd <= 0) {
        this.fireCd = 4.6 + Math.random() * 2.2;
        this._fireCannon(tgt);
      } else if (this.losOK && dist < 46 && this.mgCd <= 0 && tgt && tgt.isPlayer) {
        this.mgCd = 2.2 + Math.random() * 1.5;
        this._fireMG(tgt);
      }
    } else {
      // turret returns forward
      this.turret.rotation.y += (0 - this.turret.rotation.y) * Math.min(1, dt * 1.5);
    }
  }

  _fireCannon(tgt) {
    const g = this.game;
    this.muzzle.getWorldPosition(this._muzzleW);
    const p = this._muzzleW.clone();
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(this.muzzle.getWorldQuaternion(new THREE.Quaternion())).normalize();
    g.fx.muzzle(p, dir, 2.4);
    g.audio.tankShot(p);
    g.spawnTankShell(this, tgt, p, dir);
    // tiny recoil
    this.gun.position.z += 0.18;
  }

  _fireMG(tgt) {
    const g = this.game;
    const p = new THREE.Vector3(this.pos.x, this.pos.y + 2.3, this.pos.z);
    const dir = new THREE.Vector3(tgt.pos.x - p.x, tgt.pos.y + 1.1 - p.y, tgt.pos.z - p.z).normalize();
    const spread = 0.05;
    dir.x += (Math.random() - 0.5) * spread * 2;
    dir.y += (Math.random() - 0.5) * spread;
    dir.z += (Math.random() - 0.5) * spread * 2;
    dir.normalize();
    g.audio.shot('mg', p, false);
    g.fx.muzzle(p, dir, 1.0);
    g.fireRay({ origin: p, dir, range: 70, team: this.team, source: this, dmg: 6, headMult: 1.2, tracerColor: [1, 0.4, 0.3], shooterName: 'T-34 MG' });
  }

  dispose() {
    if (this.engineHandle) {
      this.engineHandle.stop();
      this.engineHandle = null;
    }
    if (this.root.parent) this.root.parent.remove(this.root);
    this.root.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
    });
  }
}
