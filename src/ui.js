// UI: menus, HUD, compass, minimap, pause, settings, results, kill feed.
import { t, loc, setLang, getLang } from './i18n.js';
import { saveSettings, loadProgress, saveProgress } from './save.js';
import { CHAPTERS, ALL_MISSIONS, getMission, rankForScore } from './campaign.js';
import { WEAPON_DEFS } from './weapons.js';
import { clamp, fmtTime } from './rng.js';
import { installUITemplates } from './ui-templates.js';
import { installUIHud } from './ui-hud.js';

const ACCENTS = ['#c9a84c', '#7ea0b8', '#9ec0da', '#d0803a', '#7da35a', '#c0563e'];

export class UI {
  constructor(game, input, audio, settings, opts = {}) {
    this.game = game;
    this.input = input;
    this.audio = audio;
    this.settings = settings;
    this.progress = loadProgress();
    this.deviceTouch = !!opts.isTouch;
    this.isMobile = !!opts.isMobile;
    this.isIos = /iPhone|iPad|iPod/i.test(navigator.userAgent);
    this.root = document.getElementById('ui-root');
    this.hud = document.getElementById('hud');
    this.touchEl = document.getElementById('touch');
    this.marker = document.getElementById('hud-obj-marker');
    this.screen = null;
    this.inGame = false;
    this.mission = null;
    this.result = null;
    this.settingsReturn = 'menu';
    this.deferredPrompt = null;
    this.installed = false;
    this._c = {};
    this._feed = [];
    this._feedKey = '';
    this._els = this._cacheEls();
    this._compassCtx = this._els.compass ? this._els.compass.getContext('2d') : null;
    this._mapCtx = this._els.minimap ? this._els.minimap.getContext('2d') : null;
    this._touchApplied = null;
    this._notifyUntil = 0;
    this._warnUntil = 0;
    this._hintUntil = 0;
    this._lastHeart = 0;
    this._bind();
    this._applyStaticLabels();
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      this.deferredPrompt = e;
    });
    window.addEventListener('appinstalled', () => {
      this.installed = true;
      this.deferredPrompt = null;
      if (this.screen === 'menu') this.render();
    });
    const standalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
    if (standalone) this.installed = true;
  }

  _cacheEls() {
    const $ = (id) => document.getElementById(id);
    return {
      hud: $('hud'),
      chapter: $('hud-chapter'), mission: $('hud-mission'), objText: $('hud-obj-text'), objFill: $('hud-obj-fill'), objSub: $('hud-obj-sub'),
      compass: $('compass'), objDist: $('hud-obj-dist'), marker: this.marker,
      minimap: $('minimap'), clock: $('hud-clock'), killfeed: $('killfeed'),
      radioBox: $('radio-box'), radioSpeaker: $('radio-speaker'), radioText: $('radio-text'),
      crosshair: $('crosshair'), hitmarker: $('hitmarker'),
      reloadRing: $('reload-ring'), reloadLabel: $('reload-label'), reloadCircle: document.querySelector('#reload-ring circle'),
      grenadeWarn: $('grenade-warn'), damageDirs: $('damage-dirs'),
      healthFill: $('health-fill'), healthNum: $('health-num'), staminaFill: $('stamina-fill'), stance: $('stance-indicator'),
      weaponSlots: $('weapon-slots'), weaponName: $('weapon-name'), ammoMag: $('ammo-mag'), ammoRes: $('ammo-reserve'), grenadeCount: $('grenade-count'),
      lblHealth: $('lbl-health'), lblStamina: $('lbl-stamina'), lblGrenades: $('lbl-grenades'),
      hintLine: $('hint-line'), scorePop: $('score-pop'), lowHealth: $('low-health'), vignetteHurt: $('vignette-hurt'),
    };
  }

  _bind() {
    this.root.addEventListener('click', (e) => {
      const langBtn = e.target.closest('[data-lang]');
      if (langBtn) {
        this.setLanguage(langBtn.dataset.lang);
        return;
      }
      const ord = e.target.closest('[data-order]');
      if (ord && !ord.disabled) {
        this.selectMission(ALL_MISSIONS[+ord.dataset.order]);
        return;
      }
      const act = e.target.closest('[data-act]');
      if (act) this._handleAction(act.dataset.act);
    });
    const onSet = (e) => {
      const tgt = e.target;
      if (tgt && tgt.dataset && tgt.dataset.set) this._onSettingInput(tgt);
    };
    this.root.addEventListener('input', onSet);
    this.root.addEventListener('change', onSet);

    const pauseBtn = document.getElementById('btn-pause');
    if (pauseBtn) {
      pauseBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.openPause();
      });
    }
    if (this._els.weaponSlots) {
      this._els.weaponSlots.addEventListener('click', (e) => {
        const b = e.target.closest('[data-slot]');
        if (!b || this.screen !== null) return;
        if (this.game.state === 'playing' && this.game.weapons) this.game.weapons.equipSlot(+b.dataset.slot);
      });
    }
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Escape' && this.screen === 'settings') {
        this.screen = this.settingsReturn;
        this.render();
      }
    });
  }

  // ------------------------------------------------------------ language
  setLanguage(l) {
    const lang = l === 'en' ? 'en' : 'fa';
    setLang(lang);
    this.settings.lang = lang;
    saveSettings(this.settings);
    this._c = {};
    this._applyStaticLabels();
    if (this.mission && this.game.weapons) this._buildWeaponSlots(this.game);
    this.render();
  }

  _applyStaticLabels() {
    const el = this._els;
    if (el.lblHealth) el.lblHealth.textContent = t('hud_health');
    if (el.lblStamina) el.lblStamina.textContent = t('hud_stamina');
    if (el.lblGrenades) el.lblGrenades.textContent = t('hud_grenades');
    if (el.radioSpeaker) el.radioSpeaker.textContent = getLang() === 'fa' ? 'فرماندهی' : 'HQ';
    this._c = {};
  }

  touchAllowed() {
    if (this.settings.touch === 'on') return true;
    if (this.settings.touch === 'off') return false;
    return this.deviceTouch;
  }

  // ------------------------------------------------------------ screen management
  render() {
    const s = this.screen;
    if (!s) {
      this.root.innerHTML = '';
      this.root.classList.add('hidden');
      this._syncHudVisibility();
      return;
    }
    let html = '';
    if (s === 'menu') html = this._tplMenu();
    else if (s === 'chapters') html = this._tplChapters();
    else if (s === 'briefing') html = this._tplBriefing();
    else if (s === 'settings') html = this._tplSettings();
    else if (s === 'pause') html = this._tplPause();
    else if (s === 'result') html = this._tplResult();
    this.root.classList.remove('hidden');
    this.root.innerHTML = html;
    this._syncHudVisibility();
  }

  _syncHudVisibility() {
    const showHud = this.inGame && this.screen === null;
    if (this._els.hud) {
      this._els.hud.classList.toggle('hidden', !showHud);
      this._els.hud.setAttribute('aria-hidden', showHud ? 'false' : 'true');
    }
    const touchOn = showHud && this.touchAllowed() && this.game.state === 'playing';
    if (this._touchApplied !== touchOn) {
      this._touchApplied = touchOn;
      this.input.setTouchMode(touchOn);
    }
  }

  showMenu() {
    this.inGame = false;
    this.mission = null;
    this.result = null;
    this.screen = 'menu';
    this.render();
  }

  openChapters() {
    this.audio.uiClick();
    this.screen = 'chapters';
    this.render();
  }

  selectMission(m) {
    this.audio.uiClick();
    this.mission = m;
    this.screen = 'briefing';
    this.render();
  }

  openSettings() {
    this.audio.uiClick();
    this.settingsReturn = this.screen || 'menu';
    this.screen = 'settings';
    this.render();
  }

  openPause() {
    if (this.screen !== null || !this.inGame) return;
    if (this.game.state !== 'playing') return;
    this.audio.uiClick();
    this.game.pauseGame();
    this._c = {};
    this.screen = 'pause';
    this.render();
  }

  deploy() {
    if (!this.mission) return;
    this.audio.init();
    this.audio.resume();
    this.audio.uiClick();
    this.inGame = true;
    this.screen = null;
    this._c = {};
    this._feed = [];
    this._feedKey = '';
    this.render();
    this.game.startMission(this.mission);
  }

  resume() {
    this.audio.uiClick();
    this.screen = null;
    this.render();
    this.game.resumeGame();
  }

  restart() {
    this.audio.uiClick();
    this.screen = null;
    this.inGame = true;
    this._c = {};
    this.render();
    this.game.restartMission();
  }

  quitToMenu() {
    this.audio.uiClick();
    this.inGame = false;
    this.mission = null;
    this.result = null;
    this.game.startPreview(ALL_MISSIONS[0]);
    this.showMenu();
  }

  retry() {
    this.audio.uiClick();
    this.screen = null;
    this.inGame = true;
    this._c = {};
    this._feed = [];
    this._feedKey = '';
    this.render();
    this.game.restartMission();
  }

  nextMission() {
    const m = this.result && this.result.report ? this.result.report.mission : this.mission;
    if (!m) return this.quitToMenu();
    const next = ALL_MISSIONS[m.order + 1];
    if (!next || next.order >= this.progress.unlocked) return this.quitToMenu();
    this.audio.uiClick();
    this.inGame = false;
    this.game.startPreview(next);
    this.selectMission(next);
  }

  _handleAction(act) {
    switch (act) {
      case 'play': this.openChapters(); break;
      case 'continue': {
        this.audio.uiClick();
        const next = ALL_MISSIONS[Math.min(this.progress.unlocked - 1, ALL_MISSIONS.length - 1)];
        this.selectMission(next);
        break;
      }
      case 'settings': this.openSettings(); break;
      case 'install': this.promptInstall(); break;
      case 'back-menu': this.audio.uiClick(); this.screen = 'menu'; this.render(); break;
      case 'back-chapters': this.audio.uiClick(); this.screen = 'chapters'; this.render(); break;
      case 'back-settings': this.audio.uiClick(); this.screen = this.settingsReturn; this.render(); break;
      case 'deploy': this.deploy(); break;
      case 'resume': this.resume(); break;
      case 'restart': this.restart(); break;
      case 'quit': this.quitToMenu(); break;
      case 'retry': this.retry(); break;
      case 'next': this.nextMission(); break;
    }
  }

  async promptInstall() {
    this.audio.uiClick();
    if (!this.deferredPrompt) {
      if (this.isIos) this.notify(t('btn_install_ios'), 'info');
      else this.notify(t('menu_installed'), 'info');
      return;
    }
    try {
      this.deferredPrompt.prompt();
      const res = await this.deferredPrompt.userChoice;
      if (res && res.outcome === 'accepted') this.installed = true;
      this.deferredPrompt = null;
      if (this.screen === 'menu') this.render();
    } catch {}
  }

  // ------------------------------------------------------------ templates
  // ------------------------------------------------------------ settings handling
  _onSettingInput(tgt) {
    const key = tgt.dataset.set;
    if (!key) return;
    let val;
    if (tgt.type === 'checkbox') val = tgt.checked;
    else if (tgt.type === 'range' || tgt.type === 'number') val = parseFloat(tgt.value);
    else val = tgt.value;
    if (key === 'quality' || key === 'touch' || key === 'lang') {
      // select values are strings
    }
    this.settings[key] = val;
    const valEl = this.root.querySelector(`[data-val="${key}"]`);
    if (valEl) valEl.textContent = this._fmtVal(key, val);
    this._applySettings();
    if (key === 'lang') {
      setLang(val);
      this.settings.lang = val;
      saveSettings(this.settings);
      this._applyStaticLabels();
      if (this.game.weapons) this._buildWeaponSlots(this.game);
      this.render();
    }
  }

  _applySettings() {
    saveSettings(this.settings);
    if (this.game) this.game.setSettings(this.settings);
    this.audio.setVolumes({ master: this.settings.master, sfx: this.settings.sfx, music: this.settings.music });
    this._c = {};
    const touchOn = this.inGame && this.screen === null && this.touchAllowed() && this.game.state === 'playing';
    if (this._touchApplied !== touchOn) {
      this._touchApplied = touchOn;
      this.input.setTouchMode(touchOn);
    }
  }

  // ------------------------------------------------------------ game callbacks
  _buildWeaponSlots(game) {
    const el = this._els.weaponSlots;
    if (!el || !game.weapons) return;
    el.innerHTML = game.weapons.slots.map((id) => {
      const d = WEAPON_DEFS[id];
      return `<button class="wslot" data-slot="${d.slot}">${d.slot} · ${t(d.nameKey)}</button>`;
    }).join('');
  }

  onMissionStart(mission) {
    this.mission = mission;
    this.inGame = true;
    this.screen = null;
    this._c = {};
    this._feed = [];
    this._feedKey = '';
    this._notifyUntil = 0;
    this._warnUntil = 0;
    this._hintUntil = performance.now() + 11000;
    if (this._els.radioBox) this._els.radioBox.classList.add('hidden');
    if (this._els.grenadeWarn) this._els.grenadeWarn.classList.add('hidden');
    if (this._els.killfeed) this._els.killfeed.innerHTML = '';
    if (this._els.damageDirs) this._els.damageDirs.innerHTML = '';
    this._buildWeaponSlots(this.game);
    this.render();
  }

  onMissionEnd(type, report, game) {
    this.result = { type, report };
    if (type === 'victory') {
      const m = report.mission;
      this.progress.unlocked = Math.max(this.progress.unlocked, Math.min(ALL_MISSIONS.length, m.order + 2));
      this.progress.stars[m.id] = Math.max(this.progress.stars[m.id] || 0, report.stars);
      this.progress.kills = (this.progress.kills || 0) + report.kills;
      saveProgress(this.progress);
    }
    this.screen = 'result';
    this.render();
  }

  onObjectiveChanged() {}

  onObjectiveComplete() {}

  onPlayerHurt(amount, fromPos) {
    const el = this._els;
    if (el.vignetteHurt) {
      el.vignetteHurt.classList.add('flash');
      clearTimeout(this._hurtTO);
      this._hurtTO = setTimeout(() => el.vignetteHurt.classList.remove('flash'), 90);
    }
    const p = this.game.player;
    if (el.damageDirs && fromPos && p) {
      const dx = fromPos.x - p.pos.x;
      const dz = fromPos.z - p.pos.z;
      const bearing = Math.atan2(dx, -dz);
      const rel = bearing + p.yaw;
      const d = document.createElement('div');
      d.className = 'dmg-dir';
      d.style.transform = `translate(-50%, -50%) rotate(${rel}rad) translateY(-150px)`;
      el.damageDirs.appendChild(d);
      setTimeout(() => {
        d.style.opacity = '0';
        setTimeout(() => d.remove(), 450);
      }, 650);
    }
  }

  onPlayerDeath() {
    const el = this._els;
    if (el && el.damageDirs) el.damageDirs.innerHTML = '';
  }

  onHit(head, killed) {
    const el = this._els;
    if (!el || !el.hitmarker) return;
    el.hitmarker.classList.remove('show', 'head');
    void el.hitmarker.offsetWidth;
    el.hitmarker.classList.add('show');
    if (head) el.hitmarker.classList.add('head');
    this.audio.hitmark(head);
    clearTimeout(this._hitTO);
    this._hitTO = setTimeout(() => el.hitmarker.classList.remove('show', 'head'), 170);
  }

  notify(text, kind = 'info') {
    const el = this._els;
    if (!el || !el.radioBox) return;
    this._notifyUntil = performance.now() + 4500;
    if (this._c.notify === text) return;
    this._c.notify = text;
    el.radioText.textContent = text;
    el.radioBox.classList.remove('hidden', 'warn', 'good', 'info');
    el.radioBox.classList.add(kind);
    this.audio.radio();
  }

  showWarning(text) {
    const el = this._els;
    if (!el || !el.grenadeWarn) return;
    if (!text) {
      this._warnUntil = 0;
      el.grenadeWarn.classList.add('hidden');
      return;
    }
    this._warnUntil = performance.now() + 2600;
    el.grenadeWarn.textContent = text;
    el.grenadeWarn.classList.remove('hidden');
  }

  addKillFeed(killer, victim, head, tank) {
    const now = performance.now();
    this._feed.push({ killer, victim, head: !!head, tank: !!tank, until: now + 5200, id: Math.random() });
    if (this._feed.length > 6) this._feed.shift();
  }

  popupScore(text) {
    const el = this._els;
    if (!el || !el.scorePop) return;
    const d = document.createElement('div');
    d.className = 'score-pop-item';
    d.textContent = text;
    el.scorePop.appendChild(d);
    setTimeout(() => d.remove(), 1000);
  }

  // ------------------------------------------------------------ HUD update
}

installUITemplates(UI);
installUIHud(UI);
