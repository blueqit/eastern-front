// Soldier: procedurally modelled infantry with perception, movement and firing AI.
import * as THREE from 'three';
import { clamp, lerp, angleLerp, damp, TAU } from '../rng.js';
import { metalTexture, woodDark } from '../textures.js';
import { PI, geo, raySphere, yawTo } from './common.js';

const matCache = new Map();
function soldierMats(team, winter) {
  const key = team + (winter ? ':w' : '');
  if (matCache.has(key)) return matCache.get(key);
  const pal = {
    axis: { uniform: 0x59604f, trouser: 0x4a5044, helmet: 0x3c4138, pack: 0x4b4335, skin: 0xc49a7a, boot: 0x241d16 },
    soviet: { uniform: 0x6b6040, trouser: 0x50472f, helmet: 0x4d5636, pack: 0x5a5034, skin: 0xbd8f6c, boot: 0x211a14 },
  }[team];
  if (winter) {
    pal.uniform = team === 'axis' ? 0xc7cbd0 : 0x97937e;
    pal.trouser = team === 'axis' ? 0xb3b9be : 0x716d59;
    pal.helmet = team === 'axis' ? 0xdadfe3 : 0xa6a38f;
  }
  const m = (c, rough = 0.92, mp = null) => new THREE.MeshStandardMaterial({ color: c, roughness: rough, metalness: mp ? 0.4 : 0.05, map: mp });
  const out = {
    uniform: m(pal.uniform),
    trouser: m(pal.trouser),
    helmet: m(pal.helmet, 0.8, metalTexture([60, 64, 56], 0.3)),
    pack: m(pal.pack),
    skin: m(pal.skin, 0.85),
    boot: m(pal.boot, 0.8),
    leather: m(0x2c241b, 0.85),
    metal: m(0x2b2d2c, 0.45, metalTexture([34, 36, 35], 0.3)),
    wood: new THREE.MeshStandardMaterial({ map: woodDark(), color: 0x9a7a55, roughness: 0.7 }),
    glass: m(0x1c2428, 0.2),
  };
  matCache.set(key, out);
  return out;
}

function makeSoldierGun(role, mats, g) {
  const group = new THREE.Group();
  const stock = new THREE.Mesh(g.stock, mats.wood);
  stock.position.set(0, -0.03, 0.04);
  group.add(stock);
  const barrel = new THREE.Mesh(g.barrel, mats.metal);
  const bl = role === 'mg' ? 0.9 : role === 'smg' ? 0.5 : role === 'officer' ? 0.26 : 0.62;
  barrel.scale.set(1, 1, bl / 0.6);
  barrel.position.set(0, 0.02, -0.2 - bl / 2);
  group.add(barrel);
  if (role === 'smg' || role === 'mg') {
    const mag = new THREE.Mesh(g.mag, mats.metal);
    mag.position.set(0, role === 'mg' ? -0.1 : -0.07, -0.08);
    group.add(mag);
  }
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0.02, -0.2 - bl - 0.02);
  group.add(muzzle);
  group.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.frustumCulled = false;
    }
  });
  return { group, muzzle };
}

const ROLE_DEFS = {
  rifle: { dmg: 11, minDmg: 5, spread: 0.034, range: 72, burst: 1, gap: 1.55, sound: 'rifle', hp: 100, speed: 2.7, desired: 28, score: 100 },
  smg: { dmg: 7, minDmg: 3, spread: 0.055, range: 40, burst: 4, gap: 1.8, sound: 'smg', hp: 100, speed: 3.1, desired: 15, score: 120 },
  mg: { dmg: 9, minDmg: 4, spread: 0.04, range: 78, burst: 8, gap: 2.7, sound: 'mg', hp: 130, speed: 2.1, desired: 42, score: 160 },
  officer: { dmg: 10, minDmg: 4, spread: 0.05, range: 42, burst: 2, gap: 1.5, sound: 'pistol', hp: 90, speed: 3.0, desired: 20, score: 140 },
};

// ------------------------------------------------------------------ Soldier
export class Soldier {
  constructor(game, opts) {
    this.game = game;
    this.team = opts.team;
    this.isPlayer = false;
    this.role = opts.role || 'rifle';
    this.def = ROLE_DEFS[this.role] || ROLE_DEFS.rifle;
    this.hp = (opts.hp ?? this.def.hp) * (opts.hpMult ?? 1);
    this.maxHp = this.hp;
    this.alive = true;
    this.name = opts.name || (this.team === 'soviet' ? 'Red Army' : 'Kamerad');
    this.pos = new THREE.Vector3(opts.x, game.world.heightAt(opts.x, opts.z), opts.z);
    this.home = this.pos.clone();
    this.yaw = opts.yaw ?? Math.random() * TAU;
    this.velX = 0;
    this.velZ = 0;
    this.moveSpeed = 0;
    this.alerted = false;
    this.target = null;
    this.losOK = false;
    this.lastKnown = new THREE.Vector3().copy(this.pos);
    this.targetCheck = Math.random() * 0.3;
    this.fireCd = 0.8 + Math.random() * 1.6;
    this.burstLeft = 0;
    this.burstCd = 0;
    this.strafeDir = Math.random() < 0.5 ? -1 : 1;
    this.strafeT = 1 + Math.random() * 2;
    this.wanderT = 0;
    this.wanderTarget = null;
    this.walkPhase = Math.random() * 6;
    this.aimK = 0;
    this.recoil = 0;
    this.deadT = 0;
    this.fallSign = 1;
    this.fallRoll = 0;
    this.stuckT = 0;
    this._muzzleW = new THREE.Vector3();
    this._build(opts);
    game.world.root.add(this.root);
  }

  _build(opts) {
    const g = geo();
    const world = this.game.world;
    const winter = world.biome === 'winter';
    const mats = soldierMats(this.team, winter);
    const root = new THREE.Group();
    this.root = root;
    this.mats = mats;

    const torso = new THREE.Mesh(g.torso, mats.uniform);
    torso.position.y = 1.2;
    torso.castShadow = true;
    root.add(torso);
    this.torso = torso;
    const pelvis = new THREE.Mesh(g.pelvis, mats.trouser);
    pelvis.position.y = 0.84;
    pelvis.castShadow = true;
    root.add(pelvis);
    const belt = new THREE.Mesh(g.belt, mats.leather);
    belt.position.y = 0.94;
    root.add(belt);
    const head = new THREE.Mesh(g.head, mats.skin);
    head.position.y = 1.65;
    head.castShadow = true;
    root.add(head);
    const helmet = new THREE.Mesh(g.helmet, mats.helmet);
    helmet.position.y = 1.675;
    helmet.scale.set(1, 0.94, 1.06);
    helmet.castShadow = true;
    root.add(helmet);
    if (this.role !== 'officer') {
      const pack = new THREE.Mesh(g.pack, mats.pack);
      pack.position.set(0, 1.24, 0.2);
      pack.castShadow = true;
      root.add(pack);
    }
    // arms
    this.armL = new THREE.Group();
    this.armL.position.set(0.27, 1.45, 0);
    const armLm = new THREE.Mesh(g.arm, mats.uniform);
    armLm.castShadow = true;
    this.armL.add(armLm);
    root.add(this.armL);
    this.armR = new THREE.Group();
    this.armR.position.set(-0.27, 1.45, 0);
    const armRm = new THREE.Mesh(g.arm, mats.uniform);
    armRm.castShadow = true;
    this.armR.add(armRm);
    root.add(this.armR);
    this.armL.rotation.set(-0.2, 0, -0.1);
    this.armR.rotation.set(-0.2, 0, 0.1);
    // legs
    this.legL = new THREE.Group();
    this.legL.position.set(0.115, 0.86, 0);
    const legLm = new THREE.Mesh(g.leg, mats.trouser);
    legLm.castShadow = true;
    this.legL.add(legLm);
    const bootL = new THREE.Mesh(g.boot, mats.boot);
    bootL.position.set(0, -0.78, -0.04);
    this.legL.add(bootL);
    root.add(this.legL);
    this.legR = new THREE.Group();
    this.legR.position.set(-0.115, 0.86, 0);
    const legRm = new THREE.Mesh(g.leg, mats.trouser);
    legRm.castShadow = true;
    this.legR.add(legRm);
    const bootR = new THREE.Mesh(g.boot, mats.boot);
    bootR.position.set(0, -0.78, -0.04);
    this.legR.add(bootR);
    root.add(this.legR);
    // gun
    const gun = makeSoldierGun(this.role, mats, g);
    this.gun = gun.group;
    this.muzzle = gun.muzzle;
    this.gunCartPos = new THREE.Vector3(0.16, 1.06, -0.06);
    this.gunAimPos = new THREE.Vector3(0.15, 1.43, -0.34);
    this.gun.position.copy(this.gunCartPos);
    this.gun.rotation.set(0.85, 0.15, 0.05);
    root.add(this.gun);

    if (this.role === 'officer') {
      // officer cap instead of helmet
      helmet.visible = false;
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.17, 0.09, 10), mats.helmet);
      cap.position.y = 1.79;
      root.add(cap);
      const brim = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.02, 0.14), mats.helmet);
      brim.position.set(0, 1.75, -0.15);
      root.add(brim);
    }
    root.position.copy(this.pos);
    root.rotation.y = this.yaw;
    // small scale variation
    const sc = 0.96 + Math.random() * 0.08;
    root.scale.setScalar(sc);
    this.scale = sc;
  }

  get eye() {
    return { x: this.pos.x, y: this.pos.y + 1.58, z: this.pos.z };
  }

  hitTest(origin, dir, maxDist) {
    if (!this.alive) return null;
    const p = this.pos;
    const sc = this.scale;
    const headT = raySphere(origin, dir, { x: p.x, y: p.y + 1.66 * sc, z: p.z }, 0.21 * sc);
    const torso = raySphere(origin, dir, { x: p.x, y: p.y + 1.15 * sc, z: p.z }, 0.4 * sc);
    const legs = raySphere(origin, dir, { x: p.x, y: p.y + 0.5 * sc, z: p.z }, 0.32 * sc);
    let best = Infinity, head = false;
    if (headT > 0 && headT < best) { best = headT; head = true; }
    if (torso > 0 && torso < best) { best = torso; head = false; }
    if (legs > 0 && legs < best) { best = legs; head = false; }
    if (best === Infinity || best > maxDist) return null;
    return { dist: best, head, point: new THREE.Vector3(origin.x + dir.x * best, origin.y + dir.y * best, origin.z + dir.z * best) };
  }

  // ------------------------------------------------------------ damage
  takeDamage(amount, dir, fromPlayer = false, head = false) {
    if (!this.alive) return;
    this.hp -= amount;
    const p = new THREE.Vector3(this.pos.x, this.pos.y + 1.1, this.pos.z);
    if (dir) this.game.fx.blood(p, dir);
    this.game.audio.impact('flesh', p);
    if (fromPlayer) {
      const pl = this.game.player;
      if (!this.alerted) {
        this.alerted = true;
        this.target = pl;
        this.targetCheck = 0;
      }
      this.lastKnown.copy(pl.pos);
    } else if (!this.alerted) {
      this.alerted = true;
      this.targetCheck = 0;
    }
    if (this.hp <= 0) this.die(dir, fromPlayer, head);
  }

  die(dir, fromPlayer, head) {
    if (!this.alive) return;
    this.alive = false;
    this.deadT = 0;
    this.burstLeft = 0;
    if (dir) {
      const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
      const d = dir.x * fx + dir.z * fz;
      this.fallSign = d > 0 ? -1 : 1;
      this.fallRoll = (Math.random() - 0.5) * 0.5;
    }
    this.game.onSoldierKilled(this, fromPlayer, head);
  }

  alertAt(pos, radius) {
    if (!this.alive) return;
    const d = Math.hypot(pos.x - this.pos.x, pos.z - this.pos.z);
    if (d < radius) {
      if (!this.alerted) {
        this.alerted = true;
        this.targetCheck = 0;
      }
      this.lastKnown.copy(pos);
    }
  }

  // ------------------------------------------------------------ perception
  _candidates() {
    const g = this.game;
    const arr = [];
    if (this.team === 'soviet') {
      if (g.player.alive) arr.push(g.player);
      for (const a of g.allies) if (a.alive) arr.push(a);
    } else {
      for (const e of g.enemies) if (e.alive) arr.push(e);
    }
    return arr;
  }

  _isTargetAlive(t) {
    return t && t.alive;
  }

  _targetAimPoint(t) {
    const y = t.isPlayer ? 1.25 : 1.25;
    return new THREE.Vector3(t.pos.x, t.pos.y + y, t.pos.z);
  }

  _los(t) {
    const eye = this.eye;
    const tp = this._targetAimPoint(t);
    const dx = tp.x - eye.x, dy = tp.y - eye.y, dz = tp.z - eye.z;
    const dist = Math.hypot(dx, dy, dz);
    if (dist < 0.5) return true;
    const dir = new THREE.Vector3(dx / dist, dy / dist, dz / dist);
    const hit = this.game.world.raycast(eye, dir, dist);
    return !hit || hit.dist >= dist - 0.7;
  }

  _scan() {
    const cands = this._candidates();
    let best = null;
    let bestD = Infinity;
    let bestLos = false;
    let near = null;
    let nearD = Infinity;
    for (const c of cands) {
      const dx = c.pos.x - this.pos.x, dz = c.pos.z - this.pos.z;
      const d = Math.hypot(dx, dz);
      if (d < nearD) { nearD = d; near = c; }
      if (d > 86) continue;
      if (d < bestD && this._los(c)) {
        best = c;
        bestD = d;
        bestLos = true;
      }
    }
    const detectRange = this.team === 'soviet' ? 48 : 74;
    if (best) {
      if (this.alerted || bestD < detectRange) {
        this.target = best;
        this.losOK = true;
        this.lastKnown.copy(best.pos);
        if (!this.alerted) {
          this.alerted = true;
          this.game.onSoldierAlerted && this.game.onSoldierAlerted(this);
        }
      } else {
        // not yet aware — keep patrolling
        this.losOK = false;
      }
    } else {
      this.losOK = false;
      if (!this.alerted) {
        this.target = null;
      } else if (near && nearD < 18) {
        // heard/sensed something close
        this.lastKnown.copy(near.pos);
      }
    }
    if (this.alerted && this.target && !this.target.alive) {
      this.target = null;
      this.losOK = false;
    }
  }

  // ------------------------------------------------------------ shooting
  _muzzleWorld() {
    this.muzzle.getWorldPosition(this._muzzleW);
    return this._muzzleW;
  }

  _shoot(target) {
    const g = this.game;
    const def = this.def;
    const muzzle = this._muzzleWorld().clone();
    const aimPt = this._targetAimPoint(target);
    const dir = new THREE.Vector3(aimPt.x - muzzle.x, aimPt.y - muzzle.y, aimPt.z - muzzle.z);
    const dist = dir.length();
    dir.normalize();
    // spread: distance, moving, target speed, difficulty
    let spread = def.spread * (0.75 + g.difficulty * 0.35);
    const mySpeed = Math.hypot(this.velX, this.velZ);
    spread *= 1 + mySpeed * 0.22;
    if (target.isPlayer) {
      if (target.sprinting) spread *= 1.45;
      else if (target.crouching) spread *= 1.15;
      if (g.player.lastDamageTime && g.time - g.player.lastDamageTime < 0.5) spread *= 1.4;
    }
    if (dist > 40) spread *= 1.25;
    // perpendicular basis
    const up = Math.abs(dir.y) > 0.95 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    const right = new THREE.Vector3().crossVectors(dir, up).normalize();
    const upv = new THREE.Vector3().crossVectors(right, dir).normalize();
    const a = Math.random() * TAU;
    const r = Math.sqrt(Math.random()) * spread;
    dir.addScaledVector(right, Math.cos(a) * r).addScaledVector(upv, Math.sin(a) * r).normalize();

    g.audio.shot(def.sound, muzzle, false);
    g.fx.muzzle(muzzle, dir, def.sound === 'mg' ? 0.8 : 1.0);
    g.fireRay({
      origin: muzzle,
      dir,
      range: def.range + 25,
      team: this.team,
      source: this,
      dmg: def.dmg,
      headMult: 1.6,
      tracerColor: this.team === 'soviet' ? [1.0, 0.35, 0.28] : [1.0, 0.82, 0.45],
      shooterName: this.name,
    });
    this.recoil = Math.min(1.4, this.recoil + 0.5);
  }

  // ------------------------------------------------------------ update
  update(dt) {
    if (!this.alive) {
      this._updateDead(dt);
      return;
    }
    const g = this.game;
    const def = this.def;
    this.targetCheck -= dt;
    if (this.targetCheck <= 0) {
      this.targetCheck = 0.32 + Math.random() * 0.22;
      this._scan();
    }
    this.recoil = damp(this.recoil, 0, 10, dt);

    let moveX = 0, moveZ = 0, wantSpeed = 0;
    let faceX = null, faceZ = null;

    if (!this.alerted) {
      // patrol / idle around home
      this.wanderT -= dt;
      if (this.wanderT <= 0) {
        this.wanderT = 3 + Math.random() * 5;
        const a = Math.random() * TAU;
        const r = 3 + Math.random() * 9;
        this.wanderTarget = new THREE.Vector3(
          clamp(this.home.x + Math.cos(a) * r, -170, 170),
          0,
          clamp(this.home.z + Math.sin(a) * r, -170, 170)
        );
      }
      if (this.wanderTarget) {
        const dx = this.wanderTarget.x - this.pos.x, dz = this.wanderTarget.z - this.pos.z;
        const d = Math.hypot(dx, dz);
        if (d > 1.2) {
          moveX = dx / d;
          moveZ = dz / d;
          wantSpeed = 1.1;
        } else {
          this.wanderTarget = null;
        }
      }
    } else {
      let tgt = this.target;
      const hasTgt = tgt && tgt.alive;
      if (hasTgt) {
        const dx = tgt.pos.x - this.pos.x, dz = tgt.pos.z - this.pos.z;
        const dist = Math.hypot(dx, dz);
        const nx = dx / (dist || 1), nz = dz / (dist || 1);
        faceX = dx;
        faceZ = dz;
        const desired = def.desired;
        this.strafeT -= dt;
        if (this.strafeT <= 0) {
          this.strafeT = 1.2 + Math.random() * 2.2;
          this.strafeDir = Math.random() < 0.5 ? -1 : 1;
        }
        if (!this.losOK || dist > desired + 9) {
          moveX = nx;
          moveZ = nz;
          wantSpeed = this.losOK ? 2.6 : 3.3;
          // slight zigzag while closing
          moveX += -nz * this.strafeDir * 0.35;
          moveZ += nx * this.strafeDir * 0.35;
        } else if (dist < desired - 9) {
          moveX = -nx;
          moveZ = -nz;
          wantSpeed = 1.7;
        } else {
          // hold and strafe
          moveX = -nz * this.strafeDir;
          moveZ = nx * this.strafeDir;
          wantSpeed = 1.25;
          if (!this.losOK) { moveX += nx * 0.7; moveZ += nz * 0.7; wantSpeed = 2.2; }
        }

        // firing logic
        if (this.losOK && dist < def.range) {
          if (this.burstLeft > 0) {
            this.burstCd -= dt;
            if (this.burstCd <= 0) {
              this.burstLeft--;
              this.burstCd = this.role === 'mg' ? 0.08 : this.role === 'smg' ? 0.1 : 0.34;
              this._shoot(tgt);
              if (this.burstLeft <= 0) this.fireCd = def.gap + Math.random() * 0.9;
            }
          } else {
            this.fireCd -= dt;
            if (this.fireCd <= 0) {
              this.burstLeft = this.role === 'rifle' ? 1 : this.role === 'smg' ? 3 + Math.floor(Math.random() * 3) : this.role === 'mg' ? 6 + Math.floor(Math.random() * 5) : 2;
              this.burstCd = 0;
            }
          }
        }
      } else {
        // move to last known position
        const dx = this.lastKnown.x - this.pos.x, dz = this.lastKnown.z - this.pos.z;
        const d = Math.hypot(dx, dz);
        faceX = dx;
        faceZ = dz;
        if (d > 3) {
          moveX = dx / d;
          moveZ = dz / d;
          wantSpeed = 2.9;
        } else if (this.team === 'soviet') {
          // lost the trail — return to patrol
          this.alerted = false;
          this.wanderT = 0;
        }
        // if this is an ally, regroup with the player when no enemies
        if (this.team === 'axis' && this.game.player.alive) {
          const pdx = g.player.pos.x - this.pos.x, pdz = g.player.pos.z - this.pos.z;
          const pd = Math.hypot(pdx, pdz);
          if (pd > 13) {
            moveX = pdx / pd;
            moveZ = pdz / pd;
            wantSpeed = pd > 24 ? 4.0 : 2.7;
            faceX = pdx;
            faceZ = pdz;
          }
        }
      }
      // allies always regroup with player when far away, even during combat
      if (this.team === 'axis' && g.player.alive) {
        const pdx = g.player.pos.x - this.pos.x, pdz = g.player.pos.z - this.pos.z;
        const pd = Math.hypot(pdx, pdz);
        if (pd > 30) {
          moveX = pdx / pd;
          moveZ = pdz / pd;
          wantSpeed = 4.2;
        }
      }
    }

    // normalize move
    const ml = Math.hypot(moveX, moveZ);
    if (ml > 1) { moveX /= ml; moveZ /= ml; }
    const tvx = moveX * wantSpeed;
    const tvz = moveZ * wantSpeed;
    this.velX = damp(this.velX, tvx, 7, dt);
    this.velZ = damp(this.velZ, tvz, 7, dt);

    // separation from other soldiers and the player
    let sepX = 0, sepZ = 0;
    const everyone = g.allies.concat(g.enemies);
    for (const o of everyone) {
      if (o === this || !o.alive) continue;
      const dx = this.pos.x - o.pos.x, dz = this.pos.z - o.pos.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < 0.85 * 0.85 && d2 > 1e-5) {
        const d = Math.sqrt(d2);
        sepX += (dx / d) * (0.85 - d);
        sepZ += (dz / d) * (0.85 - d);
      }
    }
    if (g.player.alive) {
      const dx = this.pos.x - g.player.pos.x, dz = this.pos.z - g.player.pos.z;
      const d2 = dx * dx + dz * dz;
      const minD = this.team === 'axis' ? 1.0 : 0.9;
      if (d2 < minD * minD && d2 > 1e-5) {
        const d = Math.sqrt(d2);
        sepX += (dx / d) * (minD - d) * 1.5;
        sepZ += (dz / d) * (minD - d) * 1.5;
      }
    }
    const prevX = this.pos.x, prevZ = this.pos.z;
    this.pos.x += (this.velX + sepX * 5) * dt;
    this.pos.z += (this.velZ + sepZ * 5) * dt;
    g.world.collide(this.pos, 0.38, this.pos.y + 0.1, this.pos.y + 1.8);
    if (Math.abs(this.pos.x) > 182) this.pos.x = clamp(this.pos.x, -182, 182);
    if (Math.abs(this.pos.z) > 182) this.pos.z = clamp(this.pos.z, -182, 182);
    const moved = Math.hypot(this.pos.x - prevX, this.pos.z - prevZ);
    this.moveSpeed = moved / Math.max(dt, 1e-4);
    this.pos.y = g.world.heightAt(this.pos.x, this.pos.z);

    // stuck handling
    if (wantSpeed > 0.5 && this.moveSpeed < 0.35) {
      this.stuckT += dt;
      if (this.stuckT > 0.7) {
        this.stuckT = 0;
        this.strafeDir *= -1;
        this.strafeT = 1.5;
        this.wanderT = 0;
        if (this.wanderTarget) this.wanderTarget = null;
      }
    } else this.stuckT = 0;

    // facing
    if (this.alerted && faceX === null && this.target) {
      faceX = this.target.pos.x - this.pos.x;
      faceZ = this.target.pos.z - this.pos.z;
    }
    let targetYaw = this.yaw;
    if (faceX !== null && (Math.abs(faceX) + Math.abs(faceZ)) > 0.05) targetYaw = yawTo(faceX, faceZ);
    else if (this.moveSpeed > 0.4) targetYaw = yawTo(this.velX, this.velZ);
    this.yaw = angleLerp(this.yaw, targetYaw, 1 - Math.exp(-6 * dt));
    this.root.rotation.y = this.yaw;

    // animation
    const mm = clamp(this.moveSpeed / 2.4, 0, 1);
    this.walkPhase += dt * (2.2 + this.moveSpeed * 2.3);
    const sw = Math.sin(this.walkPhase) * 0.62 * mm;
    this.legL.rotation.x = sw;
    this.legR.rotation.x = -sw;
    this.torso.position.y = 1.2 + Math.abs(Math.sin(this.walkPhase)) * 0.025 * mm;
    this.root.position.copy(this.pos);

    const aiming = this.alerted && this.target && this.target.alive ? 1 : 0;
    this.aimK = damp(this.aimK, aiming, 7, dt);
    const k = this.aimK;
    this.gun.position.lerpVectors(this.gunCartPos, this.gunAimPos, k);
    this.gun.position.z += this.recoil * 0.045;
    this.gun.rotation.x = lerp(0.85, 0.0, k) - this.recoil * 0.08;
    this.gun.rotation.y = lerp(0.15, 0.0, k);
    // arms follow gun
    this.armR.rotation.x = lerp(-0.25, -1.38, k) - this.recoil * 0.12;
    this.armR.rotation.z = lerp(0.12, 0.45, k);
    this.armL.rotation.x = lerp(-0.25, -1.5, k);
    this.armL.rotation.z = lerp(-0.12, -0.62, k);
    // idle breathing
    this.torso.rotation.x = lerp(0, -0.06, k);
  }

  _updateDead(dt) {
    if (this.deadT > 6) {
      if (this.root.parent) this.root.parent.remove(this.root);
      return;
    }
    this.deadT += dt;
    const k = clamp(this.deadT / 0.5, 0, 1);
    const e = k * k * (3 - 2 * k);
    this.root.rotation.x = this.fallSign * (PI / 2) * 0.93 * e;
    this.root.rotation.z = this.fallRoll * e;
    this.root.position.y = this.pos.y + Math.sin(e * PI) * 0.12;
    // loosen arms
    this.armL.rotation.x = lerp(this.armL.rotation.x, -0.3, Math.min(1, dt * 6));
    this.armR.rotation.x = lerp(this.armR.rotation.x, -0.3, Math.min(1, dt * 6));
  }

  dispose() {
    if (this.root.parent) this.root.parent.remove(this.root);
  }
}
