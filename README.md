# Eastern Front 1941–1945 — جبههٔ شرقی

A realistic WW2 Eastern Front first-person shooter that runs in the browser as an installable, offline-capable PWA.
Six chapters, twelve battles, a procedural three.js world, tanks, aircraft, weather, day/night cycle, procedural audio and a Persian/English interface.

ساخته شده توسط [@blueqit](https://github.com/blueqit) · [github.com/Bndrwe/bob](https://github.com/Bndrwe/bob)

## Play

- Live: https://blueqit.github.io/eastern-front/
- Install: open the link and choose **Install app** in the menu (or "Add to Home Screen" on mobile). After the first load the game works fully offline.

## Features

- **Campaign** — 6 chapters, 12 missions (1941–1945), 3-star rating, mission briefing, ranks and saved progress.
- **Objectives** — capture, hold, eliminate, destroy and reach zones; enemy waves, armoured counter-attacks, air raids.
- **Combat** — Kar98k, MP40, StG 44, Luger P08, Panzerfaust, stick grenades, ADS, recoil, reload, headshots, hit markers.
- **World** — procedural terrain, villages, ruins, forests, fields and Berlin streets; dynamic sky shader with clouds, stars, moon and lightning; rain, snow, fog, smoke and dust; day/night cycle.
- **Enemies** — Soviet infantry AI (patrol, alert, cover, fire), T-34 tanks, Il-2 and Stuka aircraft.
- **Audio** — fully procedural Web Audio: gunshots, bolts, footsteps by surface, explosions, ricochets, shell whizz, thunder, distant artillery, radio, adaptive music.
- **Interface** — Persian (RTL) and English, compass, minimap, kill feed, radio messages, damage indicators, touch controls on mobile, quality presets for low-end to high-end devices.
- **PWA** — installable, service worker precache, works offline, responsive on desktop and mobile (landscape).

## Controls

| Action | Desktop | Touch |
| --- | --- | --- |
| Move | W A S D / arrows | left joystick |
| Look | mouse | drag on right half |
| Fire / Aim | LMB / RMB | fire / aim buttons |
| Reload | R | reload button |
| Jump / Crouch | Space / C | jump / crouch buttons |
| Grenade | G | grenade button |
| Swap weapon | Q / Tab / X / wheel / 1–5 | swap button |
| Pause | Esc or P | pause button |

## Development

```bash
npm install
npm run dev       # http://localhost:3000
npm run build     # generates icons + production build in dist/ (includes service worker)
npm run preview   # serve the production build
npm run icons     # regenerate PWA icons from the SVG
```

Stack: [Vite](https://vite.dev) + [three.js](https://threejs.org) + [vite-plugin-pwa](https://vite-pwa-org.netlify.app). No external models, textures or sounds — everything is generated at runtime. Fonts: Vazirmatn and Oswald (OFL).

## Deploy

Pushing to `main` runs `.github/workflows/deploy.yml`, builds the app and publishes `dist/` to GitHub Pages (Settings → Pages → Source: GitHub Actions).

## Credits

Made by **@blueqit** — [github.com/Bndrwe/bob](https://github.com/Bndrwe/bob)
