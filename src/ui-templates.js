// Screen templates (menu, chapters, briefing, settings, pause, result) as UI mixin.
import { t, loc, setLang, getLang } from './i18n.js';
import { saveSettings, loadProgress, saveProgress } from './save.js';
import { CHAPTERS, ALL_MISSIONS, getMission, rankForScore } from './campaign.js';
import { WEAPON_DEFS } from './weapons.js';
import { clamp, fmtTime } from './rng.js';

const ACCENTS = ['#c9a84c', '#7ea0b8', '#9ec0da', '#d0803a', '#7da35a', '#c0563e'];

export function installUITemplates(UI) {
  Object.assign(UI.prototype, {
  _tplMenu() {
    const lang = getLang();
    const canContinue = this.progress.unlocked > 1;
    const nextOrder = Math.min(this.progress.unlocked - 1, ALL_MISSIONS.length - 1);
    const nextM = ALL_MISSIONS[nextOrder];
    const iosHint = this.isIos && !this.deferredPrompt && !this.installed;
    return `
<div class="screen menu-screen">
  <div class="menu-top">
    <div class="brand">
      <div class="brand-kicker">EASTERN FRONT · 1941–1945</div>
      <h1 class="brand-title">${t('title')}</h1>
      <div class="brand-sub">${t('subtitle')} — ${t('tagline')}</div>
    </div>
    <div class="menu-lang">
      <button class="seg ${lang === 'fa' ? 'on' : ''}" data-lang="fa">فارسی</button>
      <button class="seg ${lang === 'en' ? 'on' : ''}" data-lang="en">EN</button>
    </div>
  </div>
  <nav class="menu-nav">
    <button class="btn primary" data-act="play">${t('menu_play')}</button>
    ${canContinue ? `<button class="btn" data-act="continue">${t('menu_continue')} · ${loc(nextM.title)}</button>` : ''}
    <button class="btn" data-act="settings">${t('menu_settings')}</button>
    <button class="btn" data-act="install">${this.installed ? t('menu_installed') : t('menu_install')}</button>
  </nav>
  <footer class="menu-foot">
    <div class="credit"><bdi>${t('menu_made')}</bdi> · <bdi class="ltr"><a href="https://github.com/Bndrwe/bob" target="_blank" rel="noopener noreferrer">${t('menu_source')}</a></bdi></div>
    <div class="foot-note">${t('menu_footer')}${iosHint ? ' · ' + t('btn_install_ios') : ''}</div>
  </footer>
</div>`;
  },
  _tplChapters() {
    const cards = CHAPTERS.map((ch, ci) => {
      const accent = ACCENTS[ci % ACCENTS.length];
      const missions = ch.missions.map((m) => {
        const unlocked = m.order < this.progress.unlocked;
        const stars = this.progress.stars[m.id] || 0;
        const done = stars > 0;
        return `<button class="mission-item ${unlocked ? '' : 'locked'} ${done ? 'done' : ''}" data-order="${m.order}" ${unlocked ? '' : 'disabled'}>
          <span class="mi-num">${ch.num}.${m.missionIndex + 1}</span>
          <span class="mi-body"><span class="mi-title">${loc(m.title)}</span><span class="mi-date">${loc(m.date)}</span></span>
          <span class="mi-stars">${unlocked ? (done ? '★'.repeat(stars) + '☆'.repeat(3 - stars) : '▸') : '🔒'}</span>
        </button>`;
      }).join('');
      return `<section class="chapter-card" style="--accent:${accent}">
        <div class="cc-num">${ch.num}</div>
        <div class="cc-body">
          <div class="cc-years">${ch.years}</div>
          <h3 class="cc-title">${loc(ch.title)}</h3>
          <p class="cc-sub">${loc(ch.subtitle)}</p>
          <div class="cc-missions">${missions}</div>
        </div>
      </section>`;
    }).join('');
    return `
<div class="screen chapters-screen">
  <header class="screen-head">
    <button class="btn ghost small" data-act="back-menu">← ${t('back')}</button>
    <div class="screen-head-title"><h2>${t('chapters_title')}</h2><p>${t('chapters_sub')}</p></div>
    <div class="menu-lang">
      <button class="seg ${getLang() === 'fa' ? 'on' : ''}" data-lang="fa">فارسی</button>
      <button class="seg ${getLang() === 'en' ? 'on' : ''}" data-lang="en">EN</button>
    </div>
  </header>
  <div class="chapters-grid">${cards}</div>
</div>`;
  },
  _tplBriefing() {
    const m = this.mission;
    if (!m) return '';
    const ch = CHAPTERS[m.chapterIndex];
    const accent = ACCENTS[m.chapterIndex % ACCENTS.length];
    const wxType = m.weather && m.weather[0] ? m.weather[0].type : 'clear';
    const hh = Math.floor(m.hour);
    const mm = Math.floor((m.hour - hh) * 60);
    const timeStr = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
    const objs = m.objectives.map((o, i) => `<li><span class="obj-i">${i + 1}</span><span>${loc(o.name)}</span></li>`).join('');
    const loadout = m.loadout.map((id) => `<span class="chip">${t(WEAPON_DEFS[id].nameKey)}</span>`).join('');
    const diff = Math.round((m.difficulty || 1) * 10) / 10;
    const pips = '●'.repeat(clamp(Math.round(diff * 4), 1, 8)) + '○'.repeat(Math.max(0, 8 - clamp(Math.round(diff * 4), 1, 8)));
    const hasTanks = m.objectives.some((o) => o.type === 'destroy') || (m.waves && m.waves.tanks);
    return `
<div class="screen briefing-screen" style="--accent:${accent}">
  <div class="brief-wrap">
    <div class="brief-top">
      <button class="btn ghost small" data-act="back-chapters">← ${t('back')}</button>
      <div class="brief-kicker">${t('chapter')} ${ch.num} · ${ch.years} · ${t('mission')} ${m.missionIndex + 1}</div>
    </div>
    <h1 class="brief-title">${loc(m.title)}</h1>
    <div class="brief-meta">${loc(m.date)} · ${loc(m.location)}</div>
    <div class="brief-grid">
      <div>
        <h3 class="sect">${t('briefing')}</h3>
        <p class="brief-text">${loc(m.brief)}</p>
        <h3 class="sect">${t('objectives')}</h3>
        <ol class="obj-list">${objs}</ol>
      </div>
      <div class="brief-side">
        <div class="meta-chips">
          <span class="chip gold">☁ ${t('weather_' + wxType)}</span>
          <span class="chip">◔ ${t('time')} ${timeStr}</span>
          <span class="chip">⚔ ${t('enemy_force')}: ${m.enemyCount}${hasTanks ? ' + ' + t('hud_tanks') : ''}</span>
          <span class="chip">✚ ${t('allies')}: ${m.allies ?? 6}</span>
        </div>
        <div class="brief-line"><span>${t('difficulty')}</span><b class="pips">${pips}</b></div>
        <div class="brief-line"><span>${t('loadout')}</span><div class="chips">${loadout}</div></div>
        <button class="btn primary deploy-btn" data-act="deploy">${t('deploy')} ▸</button>
      </div>
    </div>
  </div>
</div>`;
  },
  _fmtVal(key, v) {
    if (key === 'renderScale' || key === 'particles') return Math.round(v * 100) + '%';
    if (key === 'fov') return Math.round(v) + '°';
    if (key === 'sensitivity') return Number(v).toFixed(2);
    if (key === 'master' || key === 'sfx' || key === 'music') return Math.round(v * 100) + '%';
    return String(v);
  },
  _tplSettings() {
    const s = this.settings;
    const range = (key, min, max, step) =>
      `<input type="range" data-set="${key}" min="${min}" max="${max}" step="${step}" value="${s[key]}" /><span class="set-val" data-val="${key}">${this._fmtVal(key, s[key])}</span>`;
    const check = (key) => `<input type="checkbox" data-set="${key}" ${s[key] ? 'checked' : ''} />`;
    const select = (key, opts) =>
      `<select data-set="${key}">${opts.map(([v, label]) => `<option value="${v}" ${s[key] === v ? 'selected' : ''}>${label}</option>`).join('')}</select>`;
    return `
<div class="screen overlay-screen settings-screen">
  <div class="panel-wrap settings-wrap">
    <div class="panel-head">
      <button class="btn ghost small" data-act="back-settings">← ${t('back')}</button>
      <h2>${t('settings_title')}</h2>
      <div class="menu-lang">
        <button class="seg ${getLang() === 'fa' ? 'on' : ''}" data-lang="fa">فارسی</button>
        <button class="seg ${getLang() === 'en' ? 'on' : ''}" data-lang="en">EN</button>
      </div>
    </div>
    <div class="set-grid">
      <label class="set-row"><span>${t('set_language')}</span><span class="set-control">
        <button class="seg ${s.lang === 'fa' ? 'on' : ''}" data-lang="fa">فارسی</button>
        <button class="seg ${s.lang === 'en' ? 'on' : ''}" data-lang="en">English</button>
      </span></label>
      <label class="set-row"><span>${t('set_quality')}</span><span class="set-control">${select('quality', [['auto', t('auto')], ['low', t('low')], ['medium', t('medium')], ['high', t('high')], ['ultra', t('ultra')]])}</span></label>
      <label class="set-row"><span>${t('set_render_scale')}</span><span class="set-control">${range('renderScale', 0.5, 1.25, 0.05)}</span></label>
      <label class="set-row"><span>${t('set_particles')}</span><span class="set-control">${range('particles', 0.4, 1.25, 0.05)}</span></label>
      <label class="set-row"><span>${t('set_shadows')}</span><span class="set-control">${check('shadows')}</span></label>
      <label class="set-row"><span>${t('set_bloom')}</span><span class="set-control">${check('bloom')}</span></label>
      <label class="set-row"><span>${t('set_fov')}</span><span class="set-control">${range('fov', 60, 100, 1)}</span></label>
      <label class="set-row"><span>${t('set_sensitivity')}</span><span class="set-control">${range('sensitivity', 0.3, 2, 0.05)}</span></label>
      <label class="set-row"><span>${t('set_invert_y')}</span><span class="set-control">${check('invertY')}</span></label>
      <label class="set-row"><span>${t('set_touch')}</span><span class="set-control">${select('touch', [['auto', t('auto')], ['on', t('on')], ['off', t('off')]])}</span></label>
      <label class="set-row"><span>${t('set_master')}</span><span class="set-control">${range('master', 0, 1, 0.01)}</span></label>
      <label class="set-row"><span>${t('set_sfx')}</span><span class="set-control">${range('sfx', 0, 1, 0.01)}</span></label>
      <label class="set-row"><span>${t('set_music')}</span><span class="set-control">${range('music', 0, 1, 0.01)}</span></label>
      <label class="set-row"><span>${t('set_show_fps')}</span><span class="set-control">${check('showFps')}</span></label>
    </div>
    <div class="settings-foot">
      <button class="btn primary" data-act="back-settings">${t('close')}</button>
    </div>
  </div>
</div>`;
  },
  _tplPause() {
    const m = this.mission;
    const g = this.game;
    const cur = g.objectives && g.objectives[g.objIndex];
    const objTxt = cur ? loc(cur.name) : '';
    return `
<div class="screen overlay-screen pause-screen">
  <div class="panel-wrap pause-wrap">
    <div class="pause-kicker">${m ? `${t('chapter')} ${CHAPTERS[m.chapterIndex].num} · ${loc(m.title)}` : ''}</div>
    <h1 class="pause-title">${t('pause')}</h1>
    ${objTxt ? `<div class="pause-obj">${t('hud_objective')}: ${objTxt}</div>` : ''}
    <div class="pause-stats">
      <span>${t('stats_time')} · ${fmtTime(g.stats ? g.stats.time : 0)}</span>
      <span>${t('hud_kills')} · ${g.stats ? g.stats.kills : 0}</span>
      <span>${t('stats_score')} · ${g.stats ? g.stats.score : 0}</span>
    </div>
    <div class="pause-actions">
      <button class="btn primary" data-act="resume">${t('resume')}</button>
      <button class="btn" data-act="restart">${t('restart')}</button>
      <button class="btn" data-act="settings">${t('settings')}</button>
      <button class="btn" data-act="quit">${t('quit')}</button>
    </div>
  </div>
</div>`;
  },
  _tplResult() {
    const r = this.result;
    if (!r) return '';
    const rep = r.report;
    const m = rep.mission;
    const ch = CHAPTERS[m.chapterIndex];
    const victory = r.type === 'victory';
    const hasNext = victory && m.order + 1 < ALL_MISSIONS.length;
    const starRow = victory ? `<div class="result-stars">${'★'.repeat(rep.stars)}${'☆'.repeat(Math.max(0, 3 - rep.stars))}</div>` : '';
    return `
<div class="screen overlay-screen result-screen ${victory ? 'victory' : 'defeat'}">
  <div class="panel-wrap result-wrap">
    <div class="result-kicker">${t('chapter')} ${ch.num}.${m.missionIndex + 1} · ${loc(m.title)}</div>
    <h1 class="result-title">${victory ? t('victory') : t('defeat')}</h1>
    <div class="result-sub">${victory ? t('mission_complete') : t('mission_failed')}</div>
    ${starRow}
    <div class="stats-grid">
      <div class="stat"><span>${t('stats_time')}</span><b>${fmtTime(rep.time)}</b></div>
      <div class="stat"><span>${t('stats_kills')}</span><b>${rep.kills}</b></div>
      <div class="stat"><span>${t('stats_headshots')}</span><b>${rep.headshots}</b></div>
      <div class="stat"><span>${t('stats_accuracy')}</span><b>${Math.round(rep.accuracy * 100)}%</b></div>
      <div class="stat"><span>${t('hud_tanks')}</span><b>${rep.tanks}</b></div>
      <div class="stat"><span>${t('stats_score')}</span><b>${rep.score}</b></div>
      <div class="stat wide"><span>${t('stats_rank')}</span><b>${t(rankForScore(rep.score))}</b></div>
    </div>
    <div class="result-actions">
      ${hasNext ? `<button class="btn primary" data-act="next">${t('next_mission')} ▸</button>` : ''}
      <button class="btn" data-act="retry">${t('retry')}</button>
      <button class="btn" data-act="quit">${t('quit')}</button>
    </div>
  </div>
</div>`;
  }
  });
}
