import '@fontsource/vazirmatn/arabic-400.css';
import '@fontsource/vazirmatn/arabic-700.css';
import '@fontsource/vazirmatn/latin-400.css';
import '@fontsource/vazirmatn/latin-700.css';
import '@fontsource/oswald/latin-400.css';
import '@fontsource/oswald/latin-500.css';
import '@fontsource/oswald/latin-700.css';
import './styles.css';
import './styles-screens.css';
import { Game } from './game.js';
import { Input } from './input.js';
import { AudioEngine } from './audio.js';
import { UI } from './ui.js';
import { loadSettings, saveSettings } from './save.js';
import { setLang, detectLang, t } from './i18n.js';
import { ALL_MISSIONS, getMission } from './campaign.js';

function boot() {
  const settings = loadSettings();
  const lang = settings.lang || detectLang();
  settings.lang = lang;
  setLang(lang);
  saveSettings(settings);

  const isTouch =
    window.matchMedia('(pointer: coarse)').matches ||
    (navigator.maxTouchPoints > 0 && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent));
  const isMobile = isTouch && Math.min(window.screen.width || 9999, window.screen.height || 9999) < 950;

  const canvas = document.getElementById('scene');
  const touchRoot = document.getElementById('touch');
  if (!canvas) return;

  // boot screen text
  const bootTitle = document.getElementById('boot-title');
  const bootSub = document.getElementById('boot-sub');
  const bootStatus = document.getElementById('boot-status');
  if (bootTitle) bootTitle.textContent = t('title');
  if (bootSub) bootSub.textContent = t('subtitle') + ' — ' + t('tagline');
  if (bootStatus) bootStatus.textContent = t('loading');

  const audio = new AudioEngine();
  audio.vol = { master: settings.master, sfx: settings.sfx, music: settings.music };

  const input = new Input(canvas, touchRoot);
  if (!isTouch) input.setTouchMode(false);

  let game;
  try {
    game = new Game({ canvas, input, audio, settings, isMobile });
  } catch (e) {
    console.error('WebGL init failed', e);
    if (bootStatus) bootStatus.textContent = 'WebGL is not available on this device.';
    return;
  }
  const ui = new UI(game, input, audio, settings, { isTouch, isMobile });
  game.ui = ui;
  window.__game = game;
  window.__ui = ui;

  // portrait hint on touch devices
  if (isTouch) {
    const rot = document.createElement('div');
    rot.id = 'rotate-hint';
    rot.className = 'hidden';
    rot.textContent = t('touch_rotate');
    document.body.appendChild(rot);
    const checkRot = () => {
      const portrait = window.innerHeight > window.innerWidth && window.innerWidth < 720;
      rot.classList.toggle('hidden', !portrait);
    };
    window.addEventListener('resize', checkRot);
    checkRot();
  }

  // PWA: update the boot text when the service worker is ready
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.ready.then(() => {
      console.log('[Eastern Front] offline cache ready');
    }).catch(() => {});
  }

  // Load the 3D menu backdrop after first paint
  setTimeout(() => {
    try {
      game.startPreview(getMission(Math.min(Math.max(0, ui.progress.unlocked - 1), ALL_MISSIONS.length - 1)));
    } catch (e) {
      console.error('preview failed', e);
    }
    ui.showMenu();
    const boot = document.getElementById('boot');
    if (boot) {
      boot.classList.add('done');
      setTimeout(() => boot.remove(), 1000);
    }
  }, 80);
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();
