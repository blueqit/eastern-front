// Generates the PWA icons from a small SVG using sharp.
import sharp from 'sharp';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'public', 'icons');
mkdirSync(out, { recursive: true });

const svg = (size, pad) => `
<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 512 512">
  <defs>
    <radialGradient id="bg" cx="50%" cy="38%" r="75%">
      <stop offset="0" stop-color="#3a3d2c"/>
      <stop offset="0.55" stop-color="#1b1e14"/>
      <stop offset="1" stop-color="#0a0c07"/>
    </radialGradient>
    <linearGradient id="steel" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#e8e2c8"/>
      <stop offset="1" stop-color="#8f8a70"/>
    </linearGradient>
    <filter id="grain"><feTurbulence baseFrequency="0.9" numOctaves="2" stitchTiles="stitch"/><feColorMatrix type="saturate" values="0"/><feComponentTransfer><feFuncA type="linear" slope="0.08"/></feComponentTransfer><feBlend in="SourceGraphic" mode="overlay"/></filter>
  </defs>
  <rect width="512" height="512" fill="url(#bg)"/>
  <g opacity="0.25" stroke="#c9b47a" stroke-width="2">
    <path d="M0 360 L512 360 M0 400 L512 400 M0 440 L512 440 M0 480 L512 480"/>
  </g>
  <circle cx="256" cy="256" r="${200 - pad}" fill="none" stroke="#c9a84c" stroke-width="7" opacity="0.55"/>
  <circle cx="256" cy="256" r="${176 - pad}" fill="none" stroke="#c9a84c" stroke-width="2.5" opacity="0.5" stroke-dasharray="14 10"/>
  <g transform="translate(256 262) rotate(-32) scale(1.05)">
    <path d="M-196 6 L96 6 L118 -6 L-196 -6 Z" fill="url(#steel)"/>
    <path d="M-150 -6 L-150 -16 L-40 -16 L-30 -6 Z" fill="#9a947a"/>
    <rect x="-74" y="-34" width="86" height="16" rx="4" fill="#c7c1a5"/>
    <rect x="-108" y="-30" width="30" height="9" rx="3" fill="#8d886f"/>
    <path d="M60 -6 L112 -6 L126 6 L60 6 Z" fill="#d9d2b6"/>
    <path d="M-196 6 L-214 22 L-118 22 L-88 6 Z" fill="#7a5a36"/>
    <path d="M-110 22 L-60 22 L-46 44 L-92 44 Z" fill="#6b4d2d"/>
  </g>
  <g fill="#d8b45a" opacity="0.9">
    <path d="M256 96 l10 26 28 2 -21 18 7 27 -24 -15 -24 15 7 -27 -21 -18 28 -2z"/>
  </g>
  <text x="256" y="468" text-anchor="middle" font-family="Arial Black, Arial, sans-serif" font-weight="900" font-size="44" letter-spacing="10" fill="#e7dcc0">1941</text>
</svg>`;

const targets = [
  { file: 'icon-192.png', size: 192, pad: 0 },
  { file: 'icon-512.png', size: 512, pad: 0 },
  { file: 'icon-maskable-512.png', size: 512, pad: 40 },
  { file: 'apple-touch-icon.png', size: 180, pad: 0 },
];
for (const t of targets) {
  await sharp(Buffer.from(svg(t.size, t.pad))).resize(t.size, t.size).png().toFile(join(out, t.file));
  console.log('wrote', t.file);
}
