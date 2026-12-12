# 🌌 Cosmic Atlas: The Universe to Look At

[<img src=".github/readme-header.webp" alt="Cosmic Atlas: The Universe to Look At, over a spiral galaxy drawn live in the browser, with a black hole, a nebula, a solar system and a ringworld below" width="100%">](https://the-cosmic-atlas.vercel.app)

[<picture><source media="(prefers-color-scheme: dark)" srcset="https://shieldcn.dev/badge/fly%20through%20it-live.svg?variant=secondary&amp;split=true&amp;mode=dark&amp;logo=ri:LuGlobe"><img src="https://shieldcn.dev/badge/fly%20through%20it-live.svg?variant=secondary&amp;split=true&amp;mode=light&amp;logo=ri:LuGlobe" alt="Live Site"></picture>](https://the-cosmic-atlas.vercel.app)
<picture><source media="(prefers-color-scheme: dark)" srcset="https://shieldcn.dev/badge/graphics-WebGL.svg?variant=secondary&amp;split=true&amp;mode=dark&amp;logo=webgl"><img src="https://shieldcn.dev/badge/graphics-WebGL.svg?variant=secondary&amp;split=true&amp;mode=light&amp;logo=webgl" alt="Graphics: WebGL"></picture>
[<picture><source media="(prefers-color-scheme: dark)" srcset="https://shieldcn.dev/badge/license-MIT.svg?variant=secondary&amp;split=true&amp;mode=dark&amp;logo=ri:LuScale"><img src="https://shieldcn.dev/badge/license-MIT.svg?variant=secondary&amp;split=true&amp;mode=light&amp;logo=ri:LuScale" alt="License: MIT"></picture>](LICENSE)

---

## 🧭 Project Overview

Cosmic Atlas is a website for looking at the universe rather than reading about it. Pick a ship from the dock, press Begin Your Journey and fly into a galaxy. Click a glowing point to dive into a black hole, a nebula or a solar system, or Zoom Out through the cosmic web and the observable universe to a line of other universes and beyond. A wormhole leads to a stranger galaxy of quasars, megastructures and big ideas, and guided flights and a hands-off tour show you around. Places unlock as you find them; until then the menu hints where to look.

Every scene is drawn live in the browser with WebGL shaders, with no photos or downloaded images, so it stays original and small. Each view has only a name and one short line, and every line is checked against a real source. Under every scene plays a soft hush of deep space. If 3D can't run, every page still shows a still image and works as plain HTML.

**Status:** live at https://the-cosmic-atlas.vercel.app, still being polished. 6 zoom levels, 52 places, three guided flights and a hands-off tour are built. What's next is in `context/PROGRESS_TRACKER.md`.

---

## 📸 Screenshots

| A Black Hole | A Nebula | A Quasar |
|---|---|---|
| ![Our own illustration of a black hole and its bent disc of gas](public/og/black-hole.jpg) | ![Our own illustration of a star-forming cloud](public/og/nebula.jpg) | ![Our own illustration of a quasar, its jets and host galaxy](public/og/quasar.jpg) |

---

## 💡 Ideas That Shape It

- **Cosmos alone.** The scenery fills the screen, with nothing drawn over it. Each view has a name and one line.
- **Click to travel.** Pull back from the galaxy to the cosmic web, or click a light to fall into it: the camera dives in, the screen passes through the place's own colour, and the place grows into view.
- **Honest in its few words.** Every line is tied to a checked source; every picture is an illustration.
- **Look around and listen.** Drag to turn a scene, use the wheel to zoom, and hear music and a whoosh on every flight.
- **Works without 3D.** Every screen is complete HTML with a still of its scene; the live scenes adapt to the device.

---

## 📚 Documents

| File | What it covers |
|---|---|
| `AGENTS.md` | Rules for AI coding agents (`CLAUDE.md` imports it) |
| `context/PROGRESS_TRACKER.md` | Where the work stands, the plan, the session log |
| `context/BLUEPRINT.md` | Vision, scope, editorial and sourcing rules |
| `context/DESIGN_SPEC.md` | Visual language, each screen, the flow, the screenshot checklist |
| `context/ARCHITECTURE.md` | Stack, structure, scene system, performance budgets |
| `context/DECISIONS.md` | Why things are the way they are |
| `context/SHIP_BRIEF.md` | The design brief for the five ships |
| `context/IDEAS.md` | Idea bank of future places |

---

## 🚀 Development

### Running It

Needs Node 20.9 or newer. `npm run dev` serves the site at http://localhost:3000.

```
npm install
npm run dev
```

| Script | What it does |
|---|---|
| `npm run check` | Type check, lint and the sourcing check on every line (fast, no build) |
| `npm run build` | Production build (every route is static) |
| `npm run shots` | Starts the built app and screenshots each route at 1440x900, 390x844 and 1440x900 with reduced motion into `screenshots/` |
| `npm run posters` | Renders scene stills into `public/posters/` from the built app's own scenes; build again afterwards |
| `npm run fallbacks` | Runs the scene tests on the built app: reduced motion, no WebGL, slow device, no 3D code on the 404 page, every place, the flow between scenes with and without motion, keyboard only and touch only |
| `npm run a11y` | Scans every route with axe-core, wide and on a phone; fails on serious or critical findings |
| `npm run social` | Renders the share card (`scripts/social-card.html`, over the scene stills) at 1280x640 into `.github/social-preview.png` (upload it in GitHub under Settings, Social preview) |

`npm run shots` uses Playwright's Chromium; run `npx playwright install chromium` once if it is missing.

### Deploying

The site is a Vercel project: a push to `main` deploys it, or run `vercel deploy --prod` (`.vercelignore` keeps the docs and screenshots out of the upload). Before each build, `scripts/fetch-music.mjs` fetches the private music submodule when `MUSIC_REPO_TOKEN` is set in Vercel; without it the site plays its noise bed. Canonical links, Open Graph tags, the sitemap and robots.txt use `NEXT_PUBLIC_SITE_URL` when it is set, and otherwise the Vercel project's production domain; a build anywhere else points them at a placeholder on `cosmic-atlas.example`.

All imagery is original illustration. Nothing here is a telescope photograph.

### Tech Stack

Next.js 16 (App Router), React 19, TypeScript, CSS Modules, three with React Three Fiber. Built with Claude Code.

---

## 🤝 Contributing

Cosmic Atlas is open source and contributions are welcome: new places, better scenes, faster shaders, fixes. Read [CONTRIBUTING.md](CONTRIBUTING.md) for setup and the house rules (every fact sourced, our own art only, nothing drawn over the cosmos), and look at `context/IDEAS.md` for places waiting to be built.

---

## 📄 License

The code is [MIT](LICENSE). The sound effects in `public/audio/effects/` are not covered and must not be reused.

---

> *"Indeed, in the creation of the heavens and the earth and the alternation of the day and night there are signs for people of reason."*
> — Quran 3:190, The Clear Quran ([on Quran.com](https://quran.com/3/190))
