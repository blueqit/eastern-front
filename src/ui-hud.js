// HUD rendering (hud text, compass, minimap) as UI mixin.
import { t, loc, setLang, getLang } from './i18n.js';
import { saveSettings, loadProgress, saveProgress } from './save.js';
import { CHAPTERS, ALL_MISSIONS, getMission, rankForScore } from './campaign.js';
import { WEAPON_DEFS } from './weapons.js';
import { clamp, fmtTime } from './rng.js';

export function installUIHud(UI) {
  Object.assign(UI.prototype, {
  updateHUD(game, dt) {
    if (this.screen !== null || !this.inGame) return;
    const el = this._els;
    if (!el) return;
    const now = performance.now();
    const p = game.player;
    const w = game.weapons;
    const c = this._c;

    // vitals
    const hp = Math.max(0, Math.round(p.health));
    if (c.hp !== hp) {
      c.hp = hp;
      el.healthFill.style.width = clamp(p.health, 0, 100) + '%';
      el.healthNum.textContent = hp;
      el.healthFill.classList.toggle('low', hp < 35);
    }
    const st = Math.round(p.stamina * 100);
    if (c.st !== st) {
      c.st = st;
      el.staminaFill.style.width = st + '%';
    }
    const stance = p.crouching ? '▼' : p.sprinting ? '»' : '';
    if (c.stance !== stance) {
      c.stance = stance;
      el.stance.textContent = stance;
    }
    const low = hp > 0 && hp < 32 && p.alive;
    if (c.low !== low) {
      c.low = low;
      el.lowHealth.classList.toggle('show', low);
    }
    if (low && now - this._lastHeart > 1100) {
      this._lastHeart = now;
      game.audio.heartbeat();
    }

    // weapon
    if (w && w.def) {
      const def = w.def;
      if (c.wid !== w.current) {
        c.wid = w.current;
        el.weaponName.textContent = t(def.nameKey);
        el.weaponSlots.querySelectorAll('[data-slot]').forEach((b) => b.classList.toggle('active', +b.dataset.slot === def.slot));
      }
      const mag = w.mag;
      if (c.mag !== mag) {
        c.mag = mag;
        el.ammoMag.textContent = mag;
        el.ammoMag.classList.toggle('low', mag <= Math.max(1, Math.floor(def.mag * 0.25)));
      }
      if (c.res !== w.res) {
        c.res = w.res;
        el.ammoRes.textContent = w.res;
      }
      if (c.gren !== w.grenades) {
        c.gren = w.grenades;
        el.grenadeCount.textContent = w.grenades;
      }
      let rp = -1, rl = '';
      if (w.state === 'reloading') {
        rp = 1 - w.timer / def.reload;
        rl = t('reloading');
      } else if (w.state === 'ready' && mag === 0) {
        rp = 1;
        rl = t('reload');
      }
      const rkey = rl + '|' + Math.round(rp * 24);
      if (c.rkey !== rkey) {
        c.rkey = rkey;
        if (rp < 0) el.reloadRing.classList.add('hidden');
        else {
          el.reloadRing.classList.remove('hidden');
          el.reloadLabel.textContent = rl;
          if (el.reloadCircle) {
            const L = 125.66;
            el.reloadCircle.style.strokeDashoffset = String(L * (1 - clamp(rp, 0, 1)));
          }
        }
      }
      const gap = Math.round((8 + clamp(p.horizontalSpeed / 4.2, 0, 1.4) * 9 + (w.heat || 0) * 380) * (1 - w.adsT * 0.62));
      if (c.gap !== gap) {
        c.gap = gap;
        el.crosshair.style.setProperty('--gap', gap + 'px');
      }
      const chOp = w.state === 'switching' ? '0.25' : (w.adsT > 0.6 || w.sprinting) ? '0.5' : '1';
      if (c.chOp !== chOp) {
        c.chOp = chOp;
        el.crosshair.style.opacity = chOp;
      }
    }

    // objective panel
    const mission = game.mission;
    const cur = game.objectives[game.objIndex];
    if (mission) {
      const ch = CHAPTERS[mission.chapterIndex];
      const chap = `${t('chapter')} ${ch.num} · ${ch.years}`;
      if (c.chap !== chap) {
        c.chap = chap;
        el.chapter.textContent = chap;
      }
      const mt = loc(mission.title);
      if (c.mt !== mt) {
        c.mt = mt;
        el.mission.textContent = mt;
      }
    }
    let targetPos = null;
    if (cur) {
      const unit = getLang() === 'fa' ? 'متر' : 'm';
      const title = loc(cur.name);
      let sub = '', fill = 0, cls = '';
      const dist = cur.pos ? Math.hypot(p.pos.x - cur.pos[0], p.pos.z - cur.pos[1]) : 0;
      if (cur.type === 'capture') {
        fill = cur.progress;
        cls = cur.contested ? ' contested' : ' gold';
        sub = cur.inZone
          ? (cur.contested ? t('hud_contested') : `${t('hud_capturing')} ${Math.floor(cur.progress * 100)}%`)
          : `${t('hud_reach')} · ${Math.round(dist)} ${unit}`;
        targetPos = { x: cur.pos[0], z: cur.pos[1] };
      } else if (cur.type === 'hold') {
        if (!cur.captured) {
          fill = cur.progress;
          cls = cur.contested ? ' contested' : ' gold';
          sub = cur.inZone
            ? (cur.contested ? t('hud_contested') : `${t('hud_capturing')} ${Math.floor(cur.progress * 100)}%`)
            : `${t('hud_reach')} · ${Math.round(dist)} ${unit}`;
        } else {
          fill = clamp(cur.timer / cur.duration, 0, 1);
          cls = cur.contested ? ' contested' : ' green';
          sub = `${t('hud_defending')} ${fmtTime(cur.timer)}${cur.contested ? ' · ' + t('hud_contested') : (!cur.inZone ? ' · ' + t('hud_reach') : '')}`;
        }
        targetPos = { x: cur.pos[0], z: cur.pos[1] };
      } else if (cur.type === 'eliminate') {
        fill = clamp(cur.kills / cur.count, 0, 1);
        cls = ' red';
        sub = `${t('hud_kills')} ${cur.kills} / ${cur.count}`;
        let bd = Infinity;
        for (const e of game.enemies) {
          if (!e.alive) continue;
          const d = Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z);
          if (d < bd) { bd = d; targetPos = { x: e.pos.x, z: e.pos.z }; }
        }
        if (!targetPos) targetPos = { x: p.pos.x + Math.sin(p.yaw + 1) * 40, z: p.pos.z + Math.cos(p.yaw + 1) * 40 };
      } else if (cur.type === 'destroy') {
        fill = clamp(cur.destroyedIds.length / cur.count, 0, 1);
        cls = ' red';
        sub = `${t('hud_tanks')} ${cur.destroyedIds.length} / ${cur.count}`;
        let bd = Infinity;
        for (const tk of game.tanks) {
          if (!tk.alive) continue;
          const d = Math.hypot(tk.pos.x - p.pos.x, tk.pos.z - p.pos.z);
          if (d < bd) { bd = d; targetPos = { x: tk.pos.x, z: tk.pos.z }; }
        }
      } else if (cur.type === 'reach') {
        fill = 0.15;
        cls = ' gold';
        sub = `${t('hud_reach')} · ${Math.round(dist)} ${unit}`;
        targetPos = { x: cur.pos[0], z: cur.pos[1] };
      }
      const key = title + '|' + sub + '|' + Math.round(fill * 100) + '|' + cls;
      if (c.objKey !== key) {
        c.objKey = key;
        el.objText.textContent = title;
        el.objSub.textContent = sub;
        el.objFill.style.width = Math.round(clamp(fill, 0, 1) * 100) + '%';
        el.objFill.className = 'hud-bar-fill' + cls;
      }
    }

    // clock
    if (game.world) {
      const h = Math.floor(game.world.hour);
      const m = Math.floor((game.world.hour - h) * 60);
      const str = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
      if (c.clock !== str) {
        c.clock = str;
        el.clock.textContent = `${str} · ${t('weather_' + game.world.weatherNow)}`;
      }
    }

    // compass + minimap
    this.drawCompass(game, targetPos);
    this.drawMinimap(game);

    // radio
    if (this._notifyUntil && now > this._notifyUntil) {
      this._notifyUntil = 0;
      el.radioBox.classList.add('hidden');
      this._c.notify = null;
    }
    if (this._warnUntil && now > this._warnUntil) {
      this._warnUntil = 0;
      el.grenadeWarn.classList.add('hidden');
    }

    // kill feed
    let feedDirty = false;
    if (this._feed.length) {
      const before = this._feed.length;
      this._feed = this._feed.filter((f) => f.until > now);
      if (this._feed.length !== before) feedDirty = true;
    }
    const you = t('you');
    const fkey = this._feed.map((f) => `${f.killer}>${f.victim}${f.head ? 'H' : ''}${f.tank ? 'T' : ''}`).join('|');
    if (feedDirty || fkey !== this._feedKey) {
      this._feedKey = fkey;
      el.killfeed.innerHTML = this._feed.map((f) => {
        const k = f.killer === 'You' ? you : f.killer;
        const v = f.victim === 'You' ? you : f.victim;
        const icon = f.tank ? '✸' : f.head ? '☠' : '✕';
        return `<div class="kf-item ${f.killer === 'You' ? 'player' : ''}"><b>${k}</b> <span class="kf-icon">${icon}</span> <span>${v}</span>${f.head ? `<em>${t('headshot')}</em>` : ''}</div>`;
      }).join('');
    }

    // hint / fps
    let hintTxt = '';
    if (now < this._hintUntil) hintTxt = this.touchAllowed() ? t('hint_touch') : t('hint_move');
    else if (this.settings.showFps) hintTxt = 'FPS ' + game.fps;
    if (c.hint !== hintTxt) {
      c.hint = hintTxt;
      if (hintTxt) {
        el.hintLine.textContent = hintTxt;
        el.hintLine.classList.remove('hidden');
      } else el.hintLine.classList.add('hidden');
    }
  },
  drawCompass(game, targetPos) {
    const cv = this._els.compass;
    const ctx = this._compassCtx;
    if (!cv || !ctx) return;
    const W = cv.width, H = cv.height;
    ctx.clearRect(0, 0, W, H);
    const p = game.player;
    const heading = (((-p.yaw * 180) / Math.PI) % 360 + 360) % 360;
    const half = 55, ppd = W / (half * 2);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const dirs = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
    for (let d = Math.ceil((heading - half) / 5) * 5; d <= heading + half; d += 5) {
      const off = d - heading;
      const x = W / 2 + off * ppd;
      const wd = ((d % 360) + 360) % 360;
      const major = wd % 45 === 0;
      ctx.strokeStyle = major ? 'rgba(232,220,190,.9)' : 'rgba(232,220,190,.32)';
      ctx.lineWidth = major ? 2.5 : 1.5;
      ctx.beginPath();
      ctx.moveTo(x, H - 5);
      ctx.lineTo(x, H - (major ? 19 : 12));
      ctx.stroke();
      if (major) {
        ctx.font = wd % 90 === 0 ? '700 21px Oswald, sans-serif' : '500 14px Oswald, sans-serif';
        ctx.fillStyle = wd === 0 ? '#e6b84c' : 'rgba(232,224,204,.92)';
        ctx.fillText(dirs[wd] || String(wd), x, 13);
      }
    }
    ctx.fillStyle = '#e6b84c';
    ctx.beginPath();
    ctx.moveTo(W / 2, H - 1);
    ctx.lineTo(W / 2 - 6, H - 10);
    ctx.lineTo(W / 2 + 6, H - 10);
    ctx.closePath();
    ctx.fill();

    if (targetPos) {
      const dx = targetPos.x - p.pos.x, dz = targetPos.z - p.pos.z;
      const dist = Math.hypot(dx, dz);
      const bearing = ((Math.atan2(dx, -dz) * 180) / Math.PI + 360) % 360;
      let rel = bearing - heading;
      while (rel > 180) rel -= 360;
      while (rel < -180) rel += 360;
      const clamped = clamp(rel, -half + 4, half - 4);
      const x = W / 2 + clamped * ppd;
      ctx.save();
      ctx.translate(x, H - 26);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = '#f0d06a';
      ctx.strokeStyle = 'rgba(20,16,8,.85)';
      ctx.lineWidth = 2;
      ctx.fillRect(-6, -6, 12, 12);
      ctx.strokeRect(-6, -6, 12, 12);
      ctx.restore();
      const unit = getLang() === 'fa' ? 'متر' : 'm';
      const txt = `${Math.round(dist)} ${unit}`;
      if (this._c.dist !== txt) {
        this._c.dist = txt;
        this._els.objDist.textContent = txt;
      }
    }
  },
  drawMinimap(game) {
    const cv = this._els.minimap;
    const ctx = this._mapCtx;
    if (!cv || !ctx) return;
    const S = cv.width;
    const w = game.world;
    if (!w) return;
    ctx.clearRect(0, 0, S, S);
    ctx.fillStyle = 'rgba(11,15,9,0.55)';
    ctx.fillRect(0, 0, S, S);
    const sc = S / 400;
    const X = (x) => S / 2 + x * sc;
    const Z = (z) => S / 2 + z * sc;
    // roads
    if (w.roadPts && w.roadPts.length > 1) {
      ctx.strokeStyle = 'rgba(186,166,116,0.38)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      w.roadPts.forEach((pt, i) => {
        const x = X(pt[0]), y = Z(pt[1]);
        if (i) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
      });
      ctx.stroke();
    }
    // settlements
    ctx.fillStyle = 'rgba(160,150,120,0.16)';
    for (const s of w.flatSpots) {
      if (s.r < 15) continue;
      ctx.beginPath();
      ctx.arc(X(s.x), Z(s.z), s.r * sc, 0, 6.3);
      ctx.fill();
    }
    // objectives
    game.objectives.forEach((o, i) => {
      if (!o.pos) return;
      const active = i === game.objIndex;
      ctx.beginPath();
      ctx.arc(X(o.pos[0]), Z(o.pos[1]), Math.max(3, (o.radius || 12) * sc), 0, 6.3);
      ctx.strokeStyle = o.done ? 'rgba(130,200,120,.85)' : active ? 'rgba(240,196,80,.95)' : 'rgba(210,210,200,.35)';
      ctx.lineWidth = active ? 2.2 : 1.2;
      ctx.stroke();
      if (active) {
        ctx.fillStyle = 'rgba(240,196,80,.18)';
        ctx.fill();
      }
    });
    // allies
    for (const a of game.allies) {
      if (!a.alive) continue;
      ctx.fillStyle = 'rgba(150,190,235,.92)';
      ctx.fillRect(X(a.pos.x) - 1.5, Z(a.pos.z) - 1.5, 3, 3);
    }
    // enemies
    for (const e of game.enemies) {
      if (!e.alive) continue;
      const d = Math.hypot(e.pos.x - game.player.pos.x, e.pos.z - game.player.pos.z);
      if (d < 62 || (e.alerted && d < 95)) {
        ctx.fillStyle = 'rgba(255,92,66,.95)';
        ctx.beginPath();
        ctx.arc(X(e.pos.x), Z(e.pos.z), 2.2, 0, 6.3);
        ctx.fill();
      }
    }
    // tanks
    for (const tk of game.tanks) {
      if (!tk.alive) continue;
      ctx.fillStyle = tk.team === 'soviet' ? '#ff5a3c' : '#8fb6e8';
      ctx.fillRect(X(tk.pos.x) - 3.5, Z(tk.pos.z) - 3.5, 7, 7);
    }
    // player arrow
    const p = game.player;
    ctx.save();
    ctx.translate(X(p.pos.x), Z(p.pos.z));
    ctx.rotate(-p.yaw);
    ctx.fillStyle = '#f2d98a';
    ctx.strokeStyle = 'rgba(10,10,8,.9)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(5, 5);
    ctx.lineTo(0, 2.5);
    ctx.lineTo(-5, 5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = 'rgba(240,230,200,.75)';
    ctx.font = '700 11px Oswald, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('N', S / 2, 12);
  }
  });
}
