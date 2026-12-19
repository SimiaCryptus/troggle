# Troggle

[![CI](https://github.com/Simiacryptus/troggle/actions/workflows/ci.yml/badge.svg)](https://github.com/Simiacryptus/troggle/actions/workflows/ci.yml)
[![Play on GitHub Pages](https://img.shields.io/badge/Play-GitHub%20Pages-brightgreen)](https://simiacryptus.github.io/troggle/)
[![Cognotik Games](https://img.shields.io/badge/Arcade-Cognotik%20Games-blue)](https://games.cognotik.com/games/troggle/)
[![License: Apache-2.0](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](LICENSE)

> **Spin and peel apart a floating 3D cube of letters, tracing connected paths to spell hidden words with depth-aware volumetric bonuses.**

![Troggle gameplay screenshot](demo/series/01-first-cube/screenshots/03-live-typed-path.webp)

## Play Online

- **Play this repo (GitHub Pages):** https://simiacryptus.github.io/troggle/
- **Play in the arcade:** https://games.cognotik.com/games/troggle/
- **Player guide & game overview:** See [`COGNOTIK.md`](COGNOTIK.md).

## Quick Start (Local Development)

Requires **Node.js 20+** ([download here](https://nodejs.org/)).

```bash
git clone https://github.com/Simiacryptus/troggle.git
cd troggle
./setup
./serve
```

Open **http://localhost:8080** in your browser.
_(On Windows PowerShell/CMD, run `npm run setup` and `npm run serve`.)_

## Fork & Make It Yours

This repo is designed to be forked, customized, and self-hosted for free on GitHub Pages:

1. Click **Fork** at the top right of this repository.
2. In your fork, go to **Settings → Pages** and set **Source** to **GitHub Actions**.
3. Push any change to `main` — your live playable version will automatically deploy to `https://<your-username>.github.io/troggle/`!

### Easy First Tweaks (5-Minute Experiments)

- **Change the visual themes:** Edit `theme.themecad.js` and run `npm run solve:theme`.
- **Adjust 3D scoring bonuses:** Tweak `BASE` points, `PER_EXTRA_LAYER`, `VOLUMETRIC`, or `INTERIOR_MULTIPLIER` in `js/core/scoring.js`.
- **Tune board generation & vowel balance:** Modify `VOWEL_RANGE`, `MIN_WORDS`, or `defaultMinWordLength` in `js/core/board.js`.
- **Customize letter dice distributions:** Update the dice pools in `js/data/dice.js` and verify with `./test`.

## Project Map

```text
├── index.html          # Main entry page
├── css/                # Layout styles and theme tokens
├── js/
│   ├── core/           # Pure 3D grid, trie, solver, board generator, scoring & game rules
│   ├── data/           # Letter dice pools and word dictionary
│   ├── view/           # Three.js 3D cube renderer, peel controls, and path lines
│   ├── input/          # Click/drag picker, keyboard typing, and speech input
│   ├── ui/             # HUD, settings drawer, results screen, and toasts
│   ├── color/          # Palette helpers & site-wide theme sync
│   └── workers/        # Background dictionary solver worker
├── tests/              # Fast unit tests (run with ./test)
├── e2e/                # Narrated Playwright E2E demo suite
├── theme.themecad.js   # ThemeCAD color palette definitions
├── COGNOTIK.md         # Player-facing arcade description
├── setup / serve / build / test / check  # Standard lifecycle scripts
└── .github/workflows/  # CI validation & GitHub Pages auto-deploy
```

## Scripts

| Command   | Windows / npm   | What it does                                            |
| :-------- | :-------------- | :------------------------------------------------------ |
| `./setup` | `npm run setup` | Checks Node version and installs dev dependencies       |
| `./serve` | `npm run serve` | Starts local dev server at `http://localhost:8080`      |
| `./test`  | `npm test`      | Runs fast unit tests (`./test --coverage` for coverage) |
| `./build` | `npm run build` | Builds standalone static bundle in `dist/`              |
| `./check` | `npm run check` | Runs format, lint, theme checks, tests, and build       |

## Contributing & License

Ideas, bug reports, custom dice sets, and pull requests are all welcome! See [`CONTRIBUTING.md`](CONTRIBUTING.md) for a beginner-friendly walkthrough.

Licensed under the [Apache License 2.0](LICENSE).
