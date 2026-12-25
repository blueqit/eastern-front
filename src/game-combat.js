// Player and NPC weapons, projectiles and objective updates (Game mixin).
import * as THREE from 'three';
import { clamp, lerp, damp, TAU, fmtTime } from './rng.js';
import { t } from './i18n.js';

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

export function installGameCombat(Game) {
  Object.assign(Game.prototype, {
  playerFire(def, spread, muzzlePos, camDir) {
    const origin = this.camera.position.clone();
    const dir = camDir.clone();
    const up = Math.abs(dir.y) > 0.95 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    const right = new THREE.Vector3().crossVectors(dir, up).normalize();
    const upv = new THREE.Vector3().crossVectors(right, dir).normalize();
    const a = Math.random() * TAU;
    const r = Math.sqrt(Math.random()) * spread;
    dir.addScaledVector(right, Math.cos(a) * r).addScaledVector(upv, Math.sin(a) * r).normalize();
    if (this.fx) this.fx.muzzle(muzzlePos, dir, def.muzzleScale || 1);
    this.fireRay({
      origin,
      dir,
      range: def.range,
      team: 'axis',
      source: this.player,
      dmg: def.dmg,
      headMult: def.headMult,
      tracerFrom: muzzlePos,
      tracerColor: [1.0, 0.8, 0.45],
      fromPlayer: true,
      falloff: true,
    });
  },
  fireRay(o) {
    const { origin, dir, range, team, source, dmg, headMult = 1.5, tracerColor = [1, 0.8, 0.45], tracerFrom = null, fromPlayer = false, falloff = false } = o;
    const wHit = this.world.raycast(origin, dir, range);
    let bestDist = wHit ? wHit.dist : range;
    let hit = null;
    if (team === 'soviet') {
      const pl = this.player;
      if (pl.alive) {
        const cy = pl.pos.y + (pl.crouching ? 0.95 : 1.22);
        const hy = pl.pos.y + (pl.crouching ? 0.72 : 1.6);
        const t1 = raySphere(origin, dir, { x: pl.pos.x, y: cy, z: pl.pos.z }, 0.44);
        const t2 = raySphere(origin, dir, { x: pl.pos.x, y: hy, z: pl.pos.z }, 0.24);
        let t = Infinity, head = false;
        if (t1 > 0 && t1 < t) { t = t1; head = false; }
        if (t2 > 0 && t2 < t) { t = t2; head = true; }
        if (t < bestDist) {
          bestDist = t;
          hit = { kind: 'player', dist: t, head };
        }
      }
    } else {
      for (const s of this.enemies) {
        if (!s.alive) continue;
        const h = s.hitTest(origin, dir, bestDist);
        if (h && h.dist <= bestDist) {
          bestDist = Math.min(bestDist, h.dist);
          hit = { kind: 'soldier', entity: s, dist: h.dist, head: h.head, point: h.point };
        }
      }
      for (const tk of this.tanks) {
        if (!tk.alive || tk.team !== 'soviet') continue;
        const h = tk.hitTest(origin, dir, bestDist);
        if (h && h.dist <= bestDist) {
          bestDist = Math.min(bestDist, h.dist);
          hit = { kind: 'tank', entity: tk, dist: h.dist, point: h.point };
        }
      }
    }
    const endPoint = origin.clone().addScaledVector(dir, Math.min(bestDist, range));
    if (hit) {
      if (hit.kind === 'soldier') {
        const s = hit.entity;
        let dmgOut = dmg * (hit.head ? headMult : 1);
        if (falloff) dmgOut *= clamp(1 - Math.max(0, hit.dist - range * 0.7) / range, 0.45, 1);
        this.fx.impact(hit.point, dir.clone().negate(), 'flesh');
        s.takeDamage(dmgOut, dir.clone(), fromPlayer, hit.head);
        if (fromPlayer) {
          this.stats.hits++;
          if (this.ui && this.ui.onHit) this.ui.onHit(hit.head, !s.alive);
        }
        endPoint.copy(hit.point);
      } else if (hit.kind === 'tank') {
        const tk = hit.entity;
        const dmgOut = fromPlayer ? dmg * 0.1 : dmg * 0.04;
        this.fx.impact(hit.point, dir.clone().negate(), 'metal');
        this.audio.impact('metal', hit.point);
        tk.takeDamage(dmgOut, false);
        if (fromPlayer) {
          this.stats.hits++;
          if (this.ui && this.ui.onHit) this.ui.onHit(false, false);
        }
        endPoint.copy(hit.point);
      } else if (hit.kind === 'player') {
        const d = dmg * (hit.head ? 1.7 : 1);
        this.damagePlayer(d, origin, hit.head);
        endPoint.copy(origin.clone().addScaledVector(dir, hit.dist));
      }
    } else if (wHit) {
      this.fx.impact(wHit.point, wHit.normal, wHit.surface);
      this.audio.impact(wHit.surface, wHit.point);
      if (wHit.surface === 'metal' && Math.random() < 0.35) this.audio.ricochet(wHit.point);
      endPoint.copy(wHit.point);
    }
    // near-miss whiz for enemy fire
    if (team === 'soviet' && !hit) {
      const eye = this.camera.position;
      const toP = this._tmpA.set(eye.x - origin.x, eye.y - origin.y, eye.z - origin.z);
      const tt = clamp(toP.x * dir.x + toP.y * dir.y + toP.z * dir.z, 0, bestDist);
      const cx = origin.x + dir.x * tt, cy = origin.y + dir.y * tt, cz = origin.z + dir.z * tt;
      const dd = Math.hypot(cx - eye.x, cy - eye.y, cz - eye.z);
      if (dd < 2.3 && tt > 2) this.audio.whiz(this._tmpB.set(cx, cy, cz));
    }
    const from = tracerFrom || origin;
    if (from.distanceTo(endPoint) > 1.4) this.fx.tracer(from, endPoint, tracerColor);
  },
  playerRocket(def, muzzlePos, camDir) {
    if (this.fx) this.fx.muzzle(muzzlePos, camDir, def.muzzleScale || 1);
    const pos = muzzlePos.clone();
    const vel = camDir.clone().multiplyScalar(42).add(new THREE.Vector3(0, 0.9, 0));
    const head = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color: 0x4f5638, roughness: 0.6, metalness: 0.4 });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.4, 8), mat);
    body.rotation.x = Math.PI / 2;
    head.add(body);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.22, 10), mat);
    cone.rotation.x = -Math.PI / 2;
    cone.position.z = -0.3;
    head.add(cone);
    head.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), camDir.clone().normalize());
    head.position.copy(pos);
    this.world.root.add(head);
    this.rockets.push({ pos, vel, life: 3.2, mesh: head, def, trailT: 0, team: 'axis' });
    this.alertEnemies(this.player.pos, 80, true);
  },
  throwGrenade() {
    if (!this.player.alive || !this.weapons || this.grenadeCd > 0) return;
    if (this.weapons.grenades <= 0) {
      this.audio.dry();
      return;
    }
    this.grenadeCd = 0.9;
    this.weapons.grenades--;
    this.audio.pin();
    const camDir = new THREE.Vector3();
    this.camera.getWorldDirection(camDir);
    const pos = this.camera.position.clone().addScaledVector(camDir, 0.55);
    pos.y -= 0.1;
    const vel = camDir.clone().multiplyScalar(15.5).add(new THREE.Vector3(0, 3.4, 0));
    vel.x += this.player.vel.x;
    vel.z += this.player.vel.z;
    const g = new THREE.Group();
    const wood = new THREE.MeshStandardMaterial({ color: 0x7a5a34, roughness: 0.8 });
    const metal = new THREE.MeshStandardMaterial({ color: 0x4a4e48, roughness: 0.5, metalness: 0.6 });
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.34, 6), wood);
    g.add(stick);
    const head = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.06, 0.12, 10), metal);
    head.position.y = 0.21;
    g.add(head);
    g.position.copy(pos);
    this.world.root.add(g);
    this.grenades.push({ mesh: g, pos, vel, fuse: 3.1, spin: new THREE.Vector3(this._rand(-8, 8), this._rand(-4, 4), this._rand(-8, 8)) });
    this.audio.throwWhoosh(null);
    this.alertEnemies(this.player.pos, 10, true);
  },
  spawnTankShell(tank, tgt, from, dir) {
    const miss = this._rand(1.2, 4.2);
    const tx = tgt.pos.x + this._rand(-miss, miss);
    const tz = tgt.pos.z + this._rand(-miss, miss);
    const to = new THREE.Vector3(clamp(tx, -178, 178), 0, clamp(tz, -178, 178));
    to.y = this.world.heightAt(to.x, to.z);
    const dist = from.distanceTo(to);
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 8, 6),
      new THREE.MeshBasicMaterial({ color: 0xffcc66, toneMapped: false })
    );
    mesh.position.copy(from);
    this.world.root.add(mesh);
    this.shells.push({ from: from.clone(), to, t: 0, dur: Math.max(0.35, dist / 58), team: tank.team, dmg: 130, mesh, trailT: 0 });
    if (this.ui && this.ui.showWarning && tank.team === 'soviet') this.ui.showWarning(t('msg_tank'));
  },
  spawnBomb(p, team, dirX = 0, dirZ = 0) {
    const pos = p.clone();
    const vel = new THREE.Vector3(dirX * 19 + this._rand(-1.5, 1.5), -6, dirZ * 19 + this._rand(-1.5, 1.5));
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color: 0x2c2e2a, roughness: 0.6, metalness: 0.5 });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 0.95, 8), mat);
    body.rotation.x = Math.PI / 2;
    g.add(body);
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.04, 0.35), mat);
    fin.position.z = 0.55;
    g.add(fin);
    const fin2 = fin.clone();
    fin2.rotation.z = Math.PI / 2;
    g.add(fin2);
    g.position.copy(pos);
    this.world.root.add(g);
    this.bombs.push({ mesh: g, pos, vel, team, trailT: 0 });
  },
  _spawnPlane(pt) {
    let target;
    if (pt.enemy) {
      target = [clamp(this.player.pos.x + this._rand(-14, 14), -150, 150), clamp(this.player.pos.z + this._rand(-14, 14), -150, 150)];
    } else {
      // friendly close air support: aim at the densest enemy cluster near the active objective
      const cur = this.objectives[this.objIndex];
      const ref = cur && cur.pos ? { x: cur.pos[0], z: cur.pos[1] } : { x: this.player.pos.x, z: this.player.pos.z };
      let best = null, bestScore = Infinity;
      for (const e of this.enemies) {
        if (!e.alive) continue;
        const score = Math.hypot(e.pos.x - ref.x, e.pos.z - ref.z) + Math.random() * 10;
        if (score < bestScore) { bestScore = score; best = e; }
      }
      target = best ? [best.pos.x, best.pos.z] : [ref.x, ref.z];
    }
    const team = pt.enemy ? 'soviet' : 'axis';
    const plane = new Plane(this, { team, type: pt.type || (pt.enemy ? 'il2' : 'stuka'), bombs: pt.bombs ?? 2, target });
    this.planes.push(plane);
    this.audio.radio();
    if (this.ui && this.ui.notify) this.ui.notify(t(pt.enemy ? 'msg_air' : 'msg_air_friendly'), pt.enemy ? 'warn' : 'good');
    if (pt.enemy && this.ui && this.ui.showWarning) this.ui.showWarning(t('msg_air'));
  },
  _updateSpawns(dt) {
    for (const pt of this.planeTimers) {
      pt.next -= dt;
      if (pt.next <= 0) {
        pt.next = pt.every;
        if (this.planes.length < 2) this._spawnPlane(pt);
      }
    }
  },
  _updateObjectives(dt) {
    const cur = this.objectives[this.objIndex];
    if (!cur) return;
    const p = this.player;
    if (cur.type === 'capture' || cur.type === 'hold') {
      const radius = cur.radius || 13;
      const dx = p.pos.x - cur.pos[0], dz = p.pos.z - cur.pos[1];
      const inside = Math.hypot(dx, dz) < radius;
      let enemiesInside = 0;
      for (const e of this.enemies) {
        if (e.alive && Math.hypot(e.pos.x - cur.pos[0], e.pos.z - cur.pos[1]) < radius + 1) enemiesInside++;
      }
      cur.inZone = inside;
      cur.enemiesInside = enemiesInside;
      cur.contested = inside && enemiesInside > 0;
      if (!cur.captured) {
        const rate = 1 / (cur.type === 'hold' ? 6.5 : 8);
        if (inside && p.alive) {
          if (enemiesInside > 0) {
            if (this.time - (cur._lastContestMsg ?? -99) > 7) {
              cur._lastContestMsg = this.time;
              if (this.ui && this.ui.notify) this.ui.notify(t('msg_contested'), 'warn');
            }
            cur.progress = Math.max(0, cur.progress - dt * 0.02);
          } else {
            cur.progress = Math.min(1, cur.progress + dt * rate);
            if (cur.progress >= 1) {
              cur.captured = true;
              if (this.world) this.world.setFlagOwner(cur.id, 'player');
              this.audio.radio();
              if (this.ui && this.ui.notify) this.ui.notify(t('msg_captured'), 'good');
              this.stats.score += 300;
              if (cur.type === 'capture') {
                this.completeObjective(cur);
                return;
              }
            }
          }
        } else {
          cur.progress = Math.max(0, cur.progress - dt * 0.035);
        }
      } else if (cur.type === 'hold') {
        if (inside && p.alive && enemiesInside === 0) {
          cur.timer -= dt;
          if (cur.timer <= 0) {
            this.stats.score += 500;
            this.completeObjective(cur);
            return;
          }
        }
        const waves = this.mission.waves;
        if (waves) {
          this.waveTimer -= dt;
          if (this.waveTimer <= 0 && this.enemies.length < 42) {
            this.waveTimer = waves.interval;
            const n = Math.min((waves.count || 4) + Math.floor((cur._waveN || 0) / 2), 8);
            cur._waveN = (cur._waveN || 0) + 1;
            this.spawnWave(cur, n);
            if (cur._waveN === 1 && this.ui && this.ui.notify) this.ui.notify(t('msg_incoming'), 'warn');
          }
          if (waves.tanks && (cur._tanksSpawnedWave || 0) < waves.tanks) {
            cur._holdElapsed = (cur._holdElapsed || 0) + dt;
            const at = waves.tankAt ?? 40;
            const every = waves.tankEvery ?? 999;
            if (cur._holdElapsed >= at + (cur._tanksSpawnedWave || 0) * every) {
              cur._tanksSpawnedWave = (cur._tanksSpawnedWave || 0) + 1;
              this.spawnAttackingTank(cur);
              this.audio.radio();
              if (this.ui && this.ui.notify) this.ui.notify(t('msg_tank'), 'warn');
            }
          }
        }
      }
    } else if (cur.type === 'eliminate') {
      if (cur.kills >= cur.count) {
        this.stats.score += 250;
        this.completeObjective(cur);
      }
    } else if (cur.type === 'destroy') {
      if (cur.destroyedIds.length >= cur.count) {
        this.stats.score += 400;
        this.completeObjective(cur);
      }
    } else if (cur.type === 'reach') {
      if (Math.hypot(p.pos.x - cur.pos[0], p.pos.z - cur.pos[1]) < (cur.radius || 12)) {
        this.completeObjective(cur);
      }
    }
  },
  _updateProjectiles(dt) {
    // grenades
    for (let i = this.grenades.length - 1; i >= 0; i--) {
      const g = this.grenades[i];
      g.fuse -= dt;
      g.vel.y -= 15 * dt;
      g.pos.addScaledVector(g.vel, dt);
      const gy = this.world.heightAt(g.pos.x, g.pos.z) + 0.09;
      if (g.pos.y < gy) {
        g.pos.y = gy;
        if (g.vel.y < -2) this.audio.impact('metal', g.pos);
        g.vel.y *= -0.35;
        g.vel.x *= 0.55;
        g.vel.z *= 0.55;
      }
      g.mesh.position.copy(g.pos);
      g.mesh.rotation.x += g.spin.x * dt;
      g.mesh.rotation.z += g.spin.z * dt;
      if (g.fuse <= 0) {
        const pos = g.pos.clone();
        this.world.root.remove(g.mesh);
        g.mesh.traverse((o) => o.geometry && o.geometry.dispose());
        this.grenades.splice(i, 1);
        this.fx.explosion(pos, 1.35);
        this.fx.ring(pos, 9.5, [1, 0.6, 0.25], 0.6);
        this.audio.explosion(pos, 1.4);
        if (this.ui && this.ui.showWarning && Math.hypot(pos.x - this.player.pos.x, pos.z - this.player.pos.z) < 22) this.ui.showWarning('');
        this.shake(0.8, pos);
        this.damageArea(pos, 9.5, 185, 'axis', { fromPlayer: true, playerScale: 0.5, tankDmg: 210 });
      }
    }
    // rockets
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const r = this.rockets[i];
      r.life -= dt;
      const prev = r.pos.clone();
      r.vel.y -= 3.0 * dt;
      r.pos.addScaledVector(r.vel, dt);
      r.mesh.position.copy(r.pos);
      r.trailT -= dt;
      if (r.trailT <= 0) {
        r.trailT = 0.028;
        this.fx.puff(r.pos, { count: 1, color: [0.55, 0.53, 0.5], size: [0.18, 1.5], life: [0.5, 1.3], speed: 0.3, up: 0.2, alpha: 0.4, drag: 1.4 });
        this.fx.sparks(r.pos, { count: 1, speed: 3, color: [1, 0.6, 0.25] });
      }
      const seg = r.pos.clone().sub(prev);
      const segLen = seg.length();
      const dir = seg.clone().normalize();
      let hitPoint = null;
      let hitTank = null;
      const wHit = this.world.raycast(prev, dir, segLen + 0.4);
      let best = wHit ? wHit.dist : Infinity;
      if (wHit) hitPoint = wHit.point.clone();
      // enemy soldiers & tanks
      for (const s of this.enemies) {
        if (!s.alive) continue;
        const h = s.hitTest(prev, dir, Math.min(best, segLen + 0.6));
        if (h && h.dist < best) { best = h.dist; hitPoint = h.point.clone(); hitTank = null; }
      }
      for (const tk of this.tanks) {
        if (!tk.alive || tk.team !== 'soviet') continue;
        const h = tk.hitTest(prev, dir, Math.min(best, segLen + 0.8));
        if (h && h.dist < best) { best = h.dist; hitPoint = h.point.clone(); hitTank = tk; }
      }
      const groundY = this.world.heightAt(r.pos.x, r.pos.z);
      const hitGround = r.pos.y <= groundY + 0.05;
      if (hitPoint || hitGround || r.life <= 0) {
        const pos = hitPoint || (hitGround ? new THREE.Vector3(r.pos.x, groundY + 0.1, r.pos.z) : r.pos.clone());
        this.world.root.remove(r.mesh);
        r.mesh.traverse((o) => o.geometry && o.geometry.dispose());
        this.rockets.splice(i, 1);
        this.fx.explosion(pos, 1.55);
        this.fx.ring(pos, 9, [1, 0.6, 0.25], 0.65);
        this.audio.explosion(pos, 1.5);
        this.shake(0.9, pos);
        if (hitTank) {
          hitTank.takeDamage(r.def.tankDmg * 1.05, true);
          this.fx.sparks(pos, { count: 18, speed: 12, color: [1, 0.7, 0.3] });
        }
        this.damageArea(pos, 7.2, r.def.dmg, 'axis', { fromPlayer: true, playerScale: 0.3, tankDmg: r.def.tankDmg });
      }
    }
    // tank shells
    for (let i = this.shells.length - 1; i >= 0; i--) {
      const sh = this.shells[i];
      sh.t += dt;
      const k = Math.min(1, sh.t / sh.dur);
      const x = lerp(sh.from.x, sh.to.x, k);
      const z = lerp(sh.from.z, sh.to.z, k);
      const y = lerp(sh.from.y, sh.to.y, k) + Math.sin(k * Math.PI) * 0.9;
      sh.mesh.position.set(x, y, z);
      sh.trailT -= dt;
      if (sh.trailT <= 0) {
        sh.trailT = 0.03;
        this.fx.puff({ x, y, z }, { count: 1, color: [0.6, 0.58, 0.55], size: [0.15, 1.1], life: [0.4, 1.0], speed: 0.2, up: 0.1, alpha: 0.35, drag: 1 });
      }
      if (k >= 1) {
        const pos = sh.to.clone();
        this.world.root.remove(sh.mesh);
        sh.mesh.geometry.dispose();
        sh.mesh.material.dispose();
        this.shells.splice(i, 1);
        this.fx.explosion(pos, 1.4);
        this.fx.ring(pos, 9, [1, 0.55, 0.2], 0.65);
        this.audio.explosion(pos, 1.6);
        this.shake(0.9, pos);
        this.damageArea(pos, 7.5, sh.dmg, sh.team, { playerScale: sh.team === 'soviet' ? 0.9 : 0.35, tankDmg: 0, friendlyFire: false });
      }
    }
    // aircraft bombs
    for (let i = this.bombs.length - 1; i >= 0; i--) {
      const b = this.bombs[i];
      b.vel.y -= 15 * dt;
      b.pos.addScaledVector(b.vel, dt);
      b.mesh.position.copy(b.pos);
      b.mesh.lookAt(b.pos.x + b.vel.x, b.pos.y + b.vel.y, b.pos.z + b.vel.z);
      const gy = this.world.heightAt(b.pos.x, b.pos.z);
      b.trailT -= dt;
      if (b.trailT <= 0) {
        b.trailT = 0.04;
        this.fx.puff(b.pos, { count: 1, color: [0.5, 0.5, 0.5], size: [0.1, 0.8], life: [0.25, 0.6], speed: 0.1, alpha: 0.25, drag: 1 });
      }
      if (b.pos.y <= gy + 0.3) {
        const pos = new THREE.Vector3(b.pos.x, gy + 0.2, b.pos.z);
        this.world.root.remove(b.mesh);
        b.mesh.traverse((o) => o.geometry && o.geometry.dispose());
        this.bombs.splice(i, 1);
        this.fx.explosion(pos, 2.2);
        this.fx.ring(pos, 13, [1, 0.55, 0.25], 0.8);
        this.audio.explosion(pos, 2.0);
        this.shake(1.1, pos);
        this.damageArea(pos, 11, 170, b.team, { playerScale: b.team === 'soviet' ? 0.8 : 0.3, tankDmg: 80 });
        // lingering smoke column
        this.fx.puff(pos, { count: 8, color: [0.16, 0.15, 0.14], size: [1.2, 6.5], life: [3.5, 7], speed: 1.0, up: 3.5, alpha: 0.5, grav: 0.5, drag: 0.6 });
      }
    }
  }
  });
}
