// Settings + campaign progress persistence.
const SKEY = 'easternfront.settings.v1';
const PKEY = 'easternfront.progress.v1';

export const DEFAULT_SETTINGS = {
  lang: null,
  quality: 'auto', // auto | low | medium | high | ultra
  renderScale: 1,
  shadows: true,
  bloom: true,
  particles: 1, // 0.4 | 0.7 | 1
  fov: 75,
  sensitivity: 1,
  invertY: false,
  master: 0.85,
  sfx: 0.9,
  music: 0.55,
  touch: 'auto', // auto | on | off
  showFps: false,
  hintTimer: 0.6,
};

export function loadSettings() {
  try {
    const raw = localStorage.getItem(SKEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(s) {
  try {
    localStorage.setItem(SKEY, JSON.stringify(s));
  } catch {}
}

export function loadProgress() {
  try {
    const raw = localStorage.getItem(PKEY);
    if (!raw) return { unlocked: 1, stars: {}, kills: 0 };
    return { unlocked: 1, stars: {}, kills: 0, ...JSON.parse(raw) };
  } catch {
    return { unlocked: 1, stars: {}, kills: 0 };
  }
}

export function saveProgress(unlocked) {
  try {
    localStorage.setItem(PKEY, JSON.stringify(unlocked));
  } catch {}
}
