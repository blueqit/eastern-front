// Procedural canvas textures — every surface in the game is generated at runtime.
import * as THREE from 'three';
import { mulberry32 } from './rng.js';

const cache = new Map();

function canvasTex(key, w, h, draw, opts = {}) {
  if (cache.has(key)) return cache.get(key);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  draw(ctx, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = opts.linear ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  if (opts.repeat !== false) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
  }
  t.anisotropy = opts.aniso ?? 4;
  t.needsUpdate = true;
  cache.set(key, t);
  return t;
}

function rgb(r, g, b, a = 1) {
  return `rgba(${r | 0},${g | 0},${b | 0},${a})`;
}

function jitter(base, amt, rng) {
  const j = (rng() - 0.5) * 2 * amt;
  return [base[0] + j, base[1] + j, base[2] + j];
}

function speckle(ctx, w, h, rng, count, colors, minR = 0.5, maxR = 2) {
  for (let i = 0; i < count; i++) {
    const c = colors[Math.floor(rng() * colors.length)];
    ctx.fillStyle = c;
    const r = minR + rng() * (maxR - minR);
    ctx.beginPath();
    ctx.arc(rng() * w, rng() * h, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

// ------------------------------------------------------------------ ground
export function groundTexture(biome) {
  return canvasTex('ground:' + biome, 512, 512, (ctx, w, h) => {
    const rng = mulberry32(1234 + biome.length * 77);
    const palettes = {
      fields: { base: [86, 92, 52], cols: ['rgba(60,70,34,.5)', 'rgba(120,120,62,.45)', 'rgba(96,82,50,.4)', 'rgba(48,58,28,.5)', 'rgba(150,140,86,.3)'] },
      autumn: { base: [92, 78, 48], cols: ['rgba(70,52,30,.55)', 'rgba(120,96,50,.45)', 'rgba(60,60,34,.5)', 'rgba(135,110,66,.35)', 'rgba(46,38,24,.5)'] },
      winter: { base: [206, 214, 222], cols: ['rgba(170,182,196,.5)', 'rgba(238,242,248,.6)', 'rgba(140,150,164,.3)', 'rgba(196,200,208,.5)'] },
      steppe: { base: [128, 118, 74], cols: ['rgba(100,94,54,.5)', 'rgba(154,142,88,.5)', 'rgba(88,96,52,.4)', 'rgba(170,152,100,.3)'] },
      forest: { base: [64, 74, 44], cols: ['rgba(42,52,28,.55)', 'rgba(92,88,50,.45)', 'rgba(30,42,22,.4)', 'rgba(110,96,60,.3)'] },
      urban: { base: [98, 94, 88], cols: ['rgba(64,60,56,.55)', 'rgba(132,126,116,.45)', 'rgba(78,68,56,.5)', 'rgba(50,48,46,.4)', 'rgba(160,150,132,.25)'] },
    };
    const p = palettes[biome] || palettes.fields;
    ctx.fillStyle = rgb(p.base[0], p.base[1], p.base[2]);
    ctx.fillRect(0, 0, w, h);
    // large soft blotches
    for (let i = 0; i < 70; i++) {
      const g = ctx.createRadialGradient(rng() * w, rng() * h, 0, rng() * w, rng() * h, 40 + rng() * 90);
      const c = p.cols[Math.floor(rng() * p.cols.length)];
      g.addColorStop(0, c);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }
    // fine speckles / pebbles
    speckle(ctx, w, h, rng, 5200, p.cols, 0.4, 1.8);
    if (biome === 'urban') {
      // rubble chunks
      for (let i = 0; i < 160; i++) {
        ctx.fillStyle = rng() > 0.5 ? 'rgba(58,54,50,.7)' : 'rgba(150,140,124,.5)';
        ctx.save();
        ctx.translate(rng() * w, rng() * h);
        ctx.rotate(rng() * 3.14);
        ctx.fillRect(-3 - rng() * 6, -2 - rng() * 4, 6 + rng() * 12, 4 + rng() * 8);
        ctx.restore();
      }
    }
    if (biome === 'winter') {
      for (let i = 0; i < 40; i++) {
        ctx.strokeStyle = 'rgba(160,175,195,.25)';
        ctx.lineWidth = 1 + rng() * 2;
        ctx.beginPath();
        const x = rng() * w;
        const y = rng() * h;
        ctx.moveTo(x, y);
        ctx.bezierCurveTo(x + 30 - rng() * 60, y + 10, x + 40, y + 20 + rng() * 30, x + 80 - rng() * 40, y + 40);
        ctx.stroke();
      }
    }
  }, { aniso: 8 });
}

// ------------------------------------------------------------------ building walls
export function brickTexture() {
  return canvasTex('brick', 256, 256, (ctx, w, h) => {
    const rng = mulberry32(42);
    ctx.fillStyle = '#8d8272';
    ctx.fillRect(0, 0, w, h);
    const bh = 16;
    const bw = 42;
    for (let row = 0; row < h / bh; row++) {
      const off = row % 2 ? bw / 2 : 0;
      for (let col = -1; col < w / bw + 1; col++) {
        const x = col * bw + off + 1.5;
        const y = row * bh + 1.5;
        const base = [118 + rng() * 34, 58 + rng() * 22, 40 + rng() * 16];
        const jc = jitter(base, 10, rng);
        ctx.fillStyle = rgb(jc[0], jc[1], jc[2]);
        ctx.fillRect(x, y, bw - 3, bh - 3);
        // top highlight / bottom shadow
        ctx.fillStyle = 'rgba(255,220,190,.08)';
        ctx.fillRect(x, y, bw - 3, 2);
        ctx.fillStyle = 'rgba(0,0,0,.18)';
        ctx.fillRect(x, y + bh - 5, bw - 3, 2);
      }
    }
    // soot & wear
    for (let i = 0; i < 26; i++) {
      const g = ctx.createRadialGradient(rng() * w, rng() * h, 0, rng() * w, rng() * h, 20 + rng() * 60);
      g.addColorStop(0, 'rgba(20,16,12,.28)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }
  });
}

export function plasterTexture() {
  return canvasTex('plaster', 256, 256, (ctx, w, h) => {
    const rng = mulberry32(7);
    ctx.fillStyle = '#b3a98f';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 60; i++) {
      const g = ctx.createRadialGradient(rng() * w, rng() * h, 0, rng() * w, rng() * h, 15 + rng() * 60);
      g.addColorStop(0, rng() > 0.5 ? 'rgba(120,108,86,.25)' : 'rgba(210,200,176,.3)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }
    speckle(ctx, w, h, rng, 1400, ['rgba(80,70,56,.25)', 'rgba(220,210,190,.25)'], 0.4, 1.4);
    // cracks
    ctx.strokeStyle = 'rgba(50,44,34,.45)';
    for (let i = 0; i < 6; i++) {
      ctx.lineWidth = 0.8 + rng();
      ctx.beginPath();
      let x = rng() * w;
      let y = rng() * h;
      ctx.moveTo(x, y);
      for (let s = 0; s < 5; s++) {
        x += (rng() - 0.5) * 50;
        y += rng() * 30;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  });
}

export function concreteTexture() {
  return canvasTex('concrete', 256, 256, (ctx, w, h) => {
    const rng = mulberry32(99);
    ctx.fillStyle = '#8b8a84';
    ctx.fillRect(0, 0, w, h);
    speckle(ctx, w, h, rng, 3200, ['rgba(60,60,58,.35)', 'rgba(170,168,160,.35)', 'rgba(110,106,98,.4)'], 0.5, 2.2);
    for (let i = 0; i < 14; i++) {
      const g = ctx.createLinearGradient(0, rng() * h, 0, rng() * h + 60);
      g.addColorStop(0, 'rgba(40,38,34,.3)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(rng() * w, 0, 3 + rng() * 10, h);
    }
  });
}

export function woodTexture(dark = false) {
  return canvasTex('wood:' + (dark ? 'dark' : 'light'), 256, 256, (ctx, w, h) => {
    const rng = mulberry32(dark ? 13 : 31);
    const base = dark ? [66, 46, 28] : [112, 82, 48];
    ctx.fillStyle = rgb(base[0], base[1], base[2]);
    ctx.fillRect(0, 0, w, h);
    const planks = 6;
    const ph = h / planks;
    for (let i = 0; i < planks; i++) {
      const y = i * ph;
      const c = jitter(base, 12, rng);
      ctx.fillStyle = rgb(c[0], c[1], c[2]);
      ctx.fillRect(0, y + 1, w, ph - 2);
      ctx.fillStyle = 'rgba(15,10,6,.55)';
      ctx.fillRect(0, y, w, 1.6);
      // grain
      for (let g = 0; g < 16; g++) {
        ctx.strokeStyle = `rgba(${rng() > 0.5 ? '30,18,10' : '170,130,80'},${0.08 + rng() * 0.14})`;
        ctx.lineWidth = 0.6 + rng();
        ctx.beginPath();
        const gy = y + 3 + rng() * (ph - 6);
        ctx.moveTo(0, gy);
        ctx.bezierCurveTo(w * 0.3, gy + rng() * 4 - 2, w * 0.6, gy + rng() * 4 - 2, w, gy + rng() * 3 - 1.5);
        ctx.stroke();
      }
      // nails
      ctx.fillStyle = 'rgba(20,18,16,.8)';
      ctx.beginPath();
      ctx.arc(10, y + ph / 2, 2, 0, 6.3);
      ctx.arc(w - 10, y + ph / 2, 2, 0, 6.3);
      ctx.fill();
    }
  });
}

export function roofTexture() {
  return canvasTex('roof', 256, 256, (ctx, w, h) => {
    const rng = mulberry32(55);
    ctx.fillStyle = '#5d3c30';
    ctx.fillRect(0, 0, w, h);
    const bh = 21;
    for (let row = 0; row < h / bh; row++) {
      const off = row % 2 ? 16 : 0;
      for (let col = -1; col < w / 32 + 1; col++) {
        const x = col * 32 + off;
        const y = row * bh;
        const c = jitter([98 + rng() * 30, 62 + rng() * 20, 48 + rng() * 16], 10, rng);
        ctx.fillStyle = rgb(c[0], c[1], c[2]);
        ctx.fillRect(x + 1, y + 1, 30, bh - 2);
        ctx.fillStyle = 'rgba(0,0,0,.3)';
        ctx.fillRect(x + 1, y + bh - 4, 30, 3);
      }
    }
    for (let i = 0; i < 20; i++) {
      const g = ctx.createRadialGradient(rng() * w, rng() * h, 0, rng() * w, rng() * h, 10 + rng() * 40);
      g.addColorStop(0, rng() > 0.4 ? 'rgba(40,46,30,.35)' : 'rgba(150,100,60,.25)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }
  });
}

export function metalTexture(base = [70, 74, 72], rust = 0.5) {
  return canvasTex('metal:' + base.join('_') + rust, 256, 256, (ctx, w, h) => {
    const rng = mulberry32(base[0] * 7 + 3);
    ctx.fillStyle = rgb(base[0], base[1], base[2]);
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 46; i++) {
      const g = ctx.createRadialGradient(rng() * w, rng() * h, 0, rng() * w, rng() * h, 8 + rng() * 44);
      g.addColorStop(0, Math.random() < rust ? 'rgba(126,72,38,.5)' : 'rgba(170,176,172,.28)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }
    speckle(ctx, w, h, rng, 1200, ['rgba(20,20,18,.35)', 'rgba(150,140,120,.25)'], 0.4, 1.6);
    // panel seams
    ctx.strokeStyle = 'rgba(20,20,18,.5)';
    ctx.lineWidth = 2;
    ctx.strokeRect(4, 4, w - 8, h - 8);
    ctx.beginPath();
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, h / 2);
    ctx.stroke();
    // rivets
    ctx.fillStyle = 'rgba(190,186,168,.5)';
    for (let x = 16; x < w; x += 32) {
      ctx.beginPath();
      ctx.arc(x, 12, 2.2, 0, 6.3);
      ctx.arc(x, h - 12, 2.2, 0, 6.3);
      ctx.arc(x, h / 2 - 6, 2.2, 0, 6.3);
      ctx.fill();
    }
  });
}

export function sandbagTexture() {
  return canvasTex('sandbag', 128, 128, (ctx, w, h) => {
    const rng = mulberry32(21);
    ctx.fillStyle = '#9a8660';
    ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 3) {
      for (let x = 0; x < w; x += 3) {
        ctx.fillStyle = `rgba(${rng() > 0.5 ? '60,50,30' : '200,182,140'},${0.08 + rng() * 0.1})`;
        ctx.fillRect(x + (y % 2), y, 2, 2);
      }
    }
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, 'rgba(255,240,200,.15)');
    g.addColorStop(0.6, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(0,0,0,.35)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
}

// ------------------------------------------------------------------ flags
export function flagTexture(team) {
  return canvasTex('flag:' + team, 256, 160, (ctx, w, h) => {
    if (team === 'axis') {
      // field-grey command flag with a Balkenkreuz
      ctx.fillStyle = '#4e6a52';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#d8d4c4';
      ctx.fillRect(84, 30, 88, 88);
      ctx.fillStyle = '#1c1c1c';
      ctx.fillRect(96, 64, 64, 20);
      ctx.fillRect(118, 42, 20, 64);
      ctx.fillStyle = '#d8d4c4';
      ctx.fillRect(100, 68, 56, 12);
      ctx.fillRect(122, 46, 12, 56);
      ctx.fillStyle = 'rgba(0,0,0,.12)';
      for (let i = 0; i < 160; i += 2) ctx.fillRect(0, i, w, 1);
    } else {
      // Soviet red banner with gold star
      ctx.fillStyle = '#8f1d18';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#d8b04a';
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = (i * Math.PI) / 5 - Math.PI / 2;
        const r = i % 2 ? 18 : 42;
        const x = 190 + Math.cos(a) * r;
        const y = 52 + Math.sin(a) * r;
        i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
      }
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,.14)';
      for (let i = 0; i < 160; i += 2) ctx.fillRect(0, i, w, 1);
    }
  });
}

// ------------------------------------------------------------------ sprite textures (alpha)
export function smokeTexture() {
  return canvasTex('fx:smoke', 128, 128, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const rng = mulberry32(3);
    for (let i = 0; i < 16; i++) {
      const x = w / 2 + (rng() - 0.5) * 44;
      const y = h / 2 + (rng() - 0.5) * 44;
      const r = 22 + rng() * 28;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(255,255,255,.32)');
      g.addColorStop(0.6, 'rgba(255,255,255,.12)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }
  }, { repeat: false });
}

export function glowTexture() {
  return canvasTex('fx:glow', 128, 128, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.25, 'rgba(255,255,255,.85)');
    g.addColorStop(0.55, 'rgba(255,255,255,.28)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }, { repeat: false });
}

export function ringTexture() {
  return canvasTex('fx:ring', 128, 128, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const g = ctx.createRadialGradient(w / 2, h / 2, w * 0.28, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.55, 'rgba(255,255,255,.16)');
    g.addColorStop(0.82, 'rgba(255,255,255,.85)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }, { repeat: false });
}

export function holeTexture() {
  return canvasTex('fx:hole', 64, 64, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(8,6,4,.95)');
    g.addColorStop(0.22, 'rgba(18,14,10,.85)');
    g.addColorStop(0.4, 'rgba(40,32,24,.35)');
    g.addColorStop(0.7, 'rgba(60,50,38,.12)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(10,8,6,.6)';
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + 0.3;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(w / 2 + Math.cos(a) * 6, h / 2 + Math.sin(a) * 6);
      ctx.lineTo(w / 2 + Math.cos(a) * (14 + (i % 3) * 6), h / 2 + Math.sin(a) * (14 + (i % 3) * 6));
      ctx.stroke();
    }
  }, { repeat: false });
}

export function getTex(name) {
  switch (name) {
    case 'smoke': return smokeTexture();
    case 'glow': return glowTexture();
    case 'ring': return ringTexture();
    case 'hole': return holeTexture();
    default: return glowTexture();
  }
}

// Convenience aliases
export const woodDark = () => woodTexture(true);
