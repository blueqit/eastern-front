// Player movement, camera, damage handling and mission lifecycle helpers (Game mixin).
import * as THREE from 'three';
import { clamp, lerp, damp, TAU, fmtTime } from './rng.js';
import { t } from './i18n.js';

export function installGamePlay(Game) {
  Object.assign(Game.prototype, {
  _updatePreview(dt) {
    if (!this.world) return;
    this.previewT += dt;
    this.time += dt;
    const ang = this.previewT * 0.035 + 0.6;
    const r = 74;
    const cx = 0, cz = 14;
    this.camera.position.set(cx + Math.sin(ang) * r, 24 + Math.sin(this.previewT * 0.13) * 3.5, cz + Math.cos(ang) * r);
    this.camera.lookAt(0, 5.5, 14);
    if (Math.abs(this.camera.fov - 55) > 0.01) {
      this.camera.fov = 55;
      this.camera.updateProjectionMatrix();
    }
    this.world.update(dt, this.camera);
    if (this.fx) this.fx.update(dt, this.camera, this.canvas.height);
    this.audio.update(dt, 0);
  },
  _updatePlaying(dt) {
    const input = this.input;
    const p = this.player;
    this.time += dt;
    this.stats.time += dt;
    this.grenadeCd = Math.max(0, this.grenadeCd - dt);

    if (input.pauseEdge) {
      input.pauseEdge = false;
      if (this.ui && this.ui.openPause) {
        this.ui.openPause();
        return;
      }
    }
    if (p.alive) {
      if (input.slotEdge) {
        this.weapons.equipSlot(input.slotEdge);
        input.slotEdge = null;
      }
      if (input.swapEdge) {
        this.weapons.cycle(1);
        input.swapEdge = false;
      }
      if (input.reloadEdge) {
        this.weapons.startReload();
        input.reloadEdge = false;
      }
      if (input.crouchEdge) {
        p.crouching = !p.crouching;
        input.crouchEdge = false;
      }
      if (input.grenadeEdge) {
        input.grenadeEdge = false;
        this.throwGrenade();
      }
      // look
      const sens = 0.0022 * (this.settings.sensitivity ?? 1) * (this.weapons.adsT > 0.5 ? 0.5 : 1);
      p.yaw -= input.lookDX * sens;
      p.pitch -= input.lookDY * sens * (this.settings.invertY ? -1 : 1);
      p.pitch = clamp(p.pitch, -1.45, 1.45);
      this._updatePlayer(dt);
      this.weapons.update(dt, input);
    } else {
      p.deathT += dt;
      p.horizontalSpeed = 0;
      if (this.weapons) this.weapons.update(dt, { fire: false, fireEdge: false, lookDX: 0, lookDY: 0 });
      this.targetFov = this.baseFov + 4;
    }
    input.lookDX = 0;
    input.lookDY = 0;
    input.fireEdge = false;
    input.jumpEdge = false;

    // entities
    for (const s of this.enemies) s.update(dt);
    for (const s of this.allies) s.update(dt);
    for (const tk of this.tanks) tk.update(dt);
    for (const pl of this.planes.slice()) pl.update(dt);
    this._prune(dt);
    this._updateProjectiles(dt);

    if (p.alive) {
      this._updateObjectives(dt);
      this._updateSpawns(dt);
    }
    // camera, world, fx
    this._updateCamera(dt);
    if (this.world) this.world.update(dt, this.camera);
    if (this.fx) this.fx.update(dt, this.camera, this.canvas.height);
    // audio
    this.audio.setListener(this.camera.position, p.yaw);
    let combat = 0;
    for (const e of this.enemies) {
      if (!e.alive || !e.alerted) continue;
      const d = Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z);
      if (d < 70) combat += 1 - d / 90;
    }
    combat = clamp(combat / 4, 0, 1);
    if (this.time - p.lastDamageTime < 2) combat = Math.max(combat, 0.85);
    if (p.health < 30 && p.alive) combat = Math.max(combat, 0.6);
    this.audio.update(dt, combat);

    // defeat check
    if (!p.alive && p.deathT >= 1.5 && this.state === 'playing') {
      this.endMission('defeat');
    }
    if (this.ui && this.ui.updateHUD) this.ui.updateHUD(this, dt);
  },
  _prune(dt) {
    if (this.enemies.length) {
      let need = false;
      for (const s of this.enemies) if (!s.alive && s.deadT > 6.6) { need = true; break; }
      if (need) this.enemies = this.enemies.filter((s) => s.alive || s.deadT <= 6.6);
    }
    if (this.allies.length) {
      let need = false;
      for (const s of this.allies) if (!s.alive && s.deadT > 6.6) { need = true; break; }
      if (need) this.allies = this.allies.filter((s) => s.alive || s.deadT <= 6.6);
    }
  },
  _updatePlayer(dt) {
    const p = this.player;
    const input = this.input;
    const keys = input.keys;
    let f = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
    let s = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
    f += -input.joyY;
    s += input.joyX;
    f = clamp(f, -1, 1);
    s = clamp(s, -1, 1);
    const len = Math.hypot(f, s);
    if (len > 1) { f /= len; s /= len; }
    const wantSprint = (keys.has('ShiftLeft') || keys.has('ShiftRight')) && f > 0.3 && !p.crouching && !(this.weapons && this.weapons.ads) && p.stamina > 0.04;
    p.sprinting = wantSprint;
    if (wantSprint) p.stamina = Math.max(0, p.stamina - dt * 0.17);
    else p.stamina = Math.min(1, p.stamina + dt * (p.horizontalSpeed > 0.6 ? 0.08 : 0.17));
    const baseSpeed = p.crouching ? 2.0 : wantSprint ? 6.1 : 4.15;
    const adsSlow = this.weapons && this.weapons.adsT > 0.5 ? 0.66 : 1;
    const moveSpeed = baseSpeed * adsSlow;
    const sinY = Math.sin(p.yaw), cosY = Math.cos(p.yaw);
    const fwdX = -sinY, fwdZ = -cosY, rightX = cosY, rightZ = -sinY;
    const wishX = fwdX * f + rightX * s;
    const wishZ = fwdZ * f + rightZ * s;
    const lambda = p.onGround ? 11 : 2.5;
    p.vel.x = damp(p.vel.x, wishX * moveSpeed, lambda, dt);
    p.vel.z = damp(p.vel.z, wishZ * moveSpeed, lambda, dt);
    if (input.jumpEdge && p.onGround && p.stamina > 0.08) {
      p.vel.y = 6.0;
      p.onGround = false;
      p.stamina = Math.max(0, p.stamina - 0.12);
    }
    p.vel.y -= 19 * dt;
    p.pos.x += p.vel.x * dt;
    p.pos.z += p.vel.z * dt;
    const feet = p.pos.y;
    this.world.collide(p.pos, 0.42, feet + 0.05, feet + 1.8);
    if (this.tanks.length) {
      for (const tk of this.tanks) {
        if (!tk.alive) continue;
        const dx = p.pos.x - tk.pos.x, dz = p.pos.z - tk.pos.z;
        const d = Math.hypot(dx, dz);
        if (d < 2.8 && d > 0.01) {
          p.pos.x += (dx / d) * (2.8 - d);
          p.pos.z += (dz / d) * (2.8 - d);
        }
      }
    }
    const ground = this.world.heightAt(p.pos.x, p.pos.z);
    p.pos.y += p.vel.y * dt;
    if (p.pos.y <= ground) {
      if (p.vel.y < -9.5) this.shake(0.18);
      p.pos.y = ground;
      p.vel.y = 0;
      p.onGround = true;
    } else {
      p.onGround = p.pos.y - ground < 0.06;
    }
    p.horizontalSpeed = Math.hypot(p.vel.x, p.vel.z);
    if (p.onGround && p.horizontalSpeed > 0.8) {
      p.stepAcc += p.horizontalSpeed * dt;
      const stepLen = p.sprinting ? 2.7 : p.crouching ? 1.7 : 2.15;
      if (p.stepAcc > stepLen) {
        p.stepAcc = 0;
        this.audio.footstep(this.world.surfaceAt(p.pos.x, p.pos.z), p.sprinting);
      }
      p.bobT += dt * p.horizontalSpeed * 1.75;
    }
    p.bobAmt = damp(p.bobAmt, p.onGround && p.horizontalSpeed > 0.8 ? 1 : 0, 8, dt);
    p.crouchT = damp(p.crouchT, p.crouching ? 1 : 0, 10, dt);
    // slow health regen
    if (p.alive && p.health < p.maxHealth && this.time - p.lastDamageTime > 7) {
      p.health = Math.min(p.maxHealth, p.health + dt * 3.2);
    }
  },
  _updateCamera(dt) {
    const p = this.player;
    let eyeH = lerp(1.68, 1.05, p.crouchT);
    let roll = 0;
    if (!p.alive) {
      const k = clamp(p.deathT / 0.9, 0, 1);
      eyeH = lerp(1.68, 0.34, k * k * (3 - 2 * k));
      roll = k * 0.95;
    }
    const bobY = Math.sin(p.bobT * 2) * 0.022 * p.bobAmt * (p.sprinting ? 1.55 : 1);
    this.recoilPitch = damp(this.recoilPitch, 0, 7, dt);
    this.recoilYaw = damp(this.recoilYaw, 0, 7, dt);
    this.shakeAmt = Math.max(0, this.shakeAmt - dt * 2.4);
    const sh = this.shakeAmt * this.shakeAmt;
    const shP = (Math.sin(this.time * 57.3) + Math.sin(this.time * 41.7)) * 0.008 * sh;
    const shY = (Math.sin(this.time * 49.1) + Math.cos(this.time * 33.3)) * 0.008 * sh;
    const shR = Math.sin(this.time * 37.7) * 0.01 * sh;
    this.camera.position.set(p.pos.x, p.pos.y + eyeH + bobY, p.pos.z);
    this.camera.rotation.set(p.pitch + this.recoilPitch + shP, p.yaw + this.recoilYaw + shY, roll + shR);
    const tf = this.targetFov || this.baseFov;
    if (Math.abs(this.camera.fov - tf) > 0.02) {
      this.camera.fov = damp(this.camera.fov, tf, 10, dt);
      this.camera.updateProjectionMatrix();
    }
  },
  shake(amount, pos = null) {
    let a = amount;
    if (pos) {
      const d = Math.hypot(pos.x - this.player.pos.x, pos.z - this.player.pos.z, (pos.y || 0) - this.player.pos.y);
      a = amount / (1 + d / 14);
    }
    this.shakeAmt = Math.min(1.6, this.shakeAmt + a);
  },
  addRecoil(pitchDeg, yawDeg) {
    this.recoilPitch += pitchDeg * 0.0072;
    this.recoilYaw += yawDeg * 0.0072;
  },
  alertEnemies(pos, radius, rifle = false) {
    for (const e of this.enemies) {
      if (!e.alive) continue;
      if (Math.hypot(e.pos.x - pos.x, e.pos.z - pos.z) < radius) {
        e.alertAt(pos, radius);
        if (!rifle || Math.random() < 0.6) e.lastKnown.set(this.player.pos.x, this.player.pos.y, this.player.pos.z);
      }
    }
  },
  onSoldierAlerted(s) {
    if (s.team !== 'soviet') return;
    // shout to comrades
    for (const e of this.enemies) {
      if (e === s || !e.alive) continue;
      const d = Math.hypot(e.pos.x - s.pos.x, e.pos.z - s.pos.z);
      if (d < 16) e.alertAt(this.player.pos, 16);
    }
    if (this.ui && this.ui.notify && this.time - (this._lastContact || -99) > 18) {
      this._lastContact = this.time;
      this.ui.notify(t('msg_heads_up'), 'info');
    }
  },
  onSoldierKilled(s, fromPlayer, head) {
    if (s.team === 'soviet') {
      if (fromPlayer) {
        this.stats.kills++;
        if (head) this.stats.headshots++;
        const gain = Math.round((head ? 150 : 100) * (0.8 + this.difficulty * 0.2));
        this.stats.score += gain;
        if (this.ui) {
          this.ui.addKillFeed(s.name, 'You', head, false);
          this.ui.popupScore('+' + gain);
        }
        this.audio.killConfirm();
        const cur = this.objectives[this.objIndex];
        if (cur && cur.type === 'eliminate') cur.kills = (cur.kills || 0) + 1;
      }
      // comrades react
      for (const e of this.enemies) {
        if (!e.alive || e === s) continue;
        if (Math.hypot(e.pos.x - s.pos.x, e.pos.z - s.pos.z) < 13) {
          e.alertAt(s.pos, 13);
          e.lastKnown.copy(this.player.pos);
        }
      }
    } else if (s.team === 'axis') {
      if (this.ui && fromPlayer !== true) this.ui.addKillFeed('Red Army', s.name, head || false, false);
    }
  },
  onTankKilled(tank, fromPlayer) {
    if (tank.objId) {
      const obj = this.objectives.find((o) => o.id === tank.objId);
      if (obj && obj.destroyedIds && !obj.destroyedIds.includes(tank.uid)) obj.destroyedIds.push(tank.uid);
    }
    if (fromPlayer) {
      this.stats.tanks++;
      this.stats.score += 450;
      if (this.ui) {
        this.ui.addKillFeed(tank.name, 'You', false, true);
        this.ui.popupScore('+450');
      }
      this.audio.killConfirm();
    } else if (this.ui) {
      this.ui.addKillFeed('Kamerad', tank.name, false, true);
    }
  },
  onPlaneDone(plane) {
    if (this._disposing) return;
    this.planes = this.planes.filter((p) => p !== plane);
  },
  damagePlayer(amount, fromPos, head = false) {
    const p = this.player;
    if (!p.alive || amount <= 0) return;
    p.health -= amount;
    p.lastDamageTime = this.time;
    p.lastDamageFrom = fromPos ? fromPos.clone() : null;
    this.audio.hurt();
    this.shake(Math.min(0.85, 0.22 + amount * 0.014));
    if (this.ui && this.ui.onPlayerHurt) this.ui.onPlayerHurt(amount, fromPos);
    if (p.health <= 0) {
      p.health = 0;
      p.alive = false;
      p.deathT = 0;
      p.deathRoll = (Math.random() - 0.5) * 0.4;
      this.audio.killConfirm();
      if (this.ui && this.ui.onPlayerDeath) this.ui.onPlayerDeath();
    }
  },
  damageArea(pos, radius, maxDmg, team, opts = {}) {
    const src = new THREE.Vector3(pos.x, pos.y, pos.z);
    // soldiers
    const list = this.enemies.concat(this.allies);
    for (const s of list) {
      if (!s.alive) continue;
      const d = Math.hypot(s.pos.x - pos.x, s.pos.z - pos.z);
      if (d > radius) continue;
      const fall = 1 - 0.78 * (d / radius);
      let dmg = maxDmg * fall;
      if (s.team === team) dmg *= 0.35;
      const dir = new THREE.Vector3(s.pos.x - pos.x, 0.3, s.pos.z - pos.z).normalize();
      s.takeDamage(dmg, dir, !!opts.fromPlayer && s.team !== 'axis', false);
    }
    // player
    const p = this.player;
    if (p.alive && !opts.noPlayer) {
      const d = Math.hypot(p.pos.x - pos.x, p.pos.z - pos.z);
      if (d < radius) {
        const fall = 1 - 0.8 * (d / radius);
        const scale = opts.playerScale ?? 0.6;
        const dmg = maxDmg * fall * scale;
        this.damagePlayer(dmg, src, false);
      }
    }
    // tanks
    if (opts.tankDmg) {
      for (const tk of this.tanks) {
        if (!tk.alive) continue;
        if (team === 'soviet' && tk.team === 'soviet') continue;
        const d = Math.hypot(tk.pos.x - pos.x, tk.pos.z - pos.z);
        if (d < radius + 2.2) {
          const fall = 1 - 0.55 * Math.min(1, d / (radius + 2.2));
          tk.takeDamage(opts.tankDmg * fall, !!opts.fromPlayer);
        }
      }
    }
    // alert enemies to the blast
    for (const e of this.enemies) {
      if (e.alive && Math.hypot(e.pos.x - pos.x, e.pos.z - pos.z) < radius + 25) e.alertAt(pos, radius + 25);
    }
  }
  });
}
