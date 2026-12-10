# Troggle — Multiplayer Design

> **Pattern:** Pattern 1 (Communal Shared Board) & Pattern 4 (Seeded Race)  
> **Players:** 2–8 (host configurable; default 4)  
> **Server Primitives Used:** Monotonic `seq`, `?since=seq` ring-buffer replay, atomic `claimKey` (Communal Blitz only); `turnMode: false`  
> **Hosting / Origin:** Same-origin on `https://games.cognotik.com/games/troggle/` (`/api/mp/*`, `/ws/mp/*`)

---

## 1. Concept & Player Experience

Friends share a single link and drop onto the exact same 3D letter cube (3³–6³) or Classic 2D Boggle tray (4×4 / 5×5) with a synchronized countdown and clock. Each player freely spins, zooms, peels layers apart, types, taps, or speaks words at full local 60 fps while watching a compact live rival strip track everyone's word count and score.

- **Classic Boggle (Seeded Race):** Pure tabletop tension. Players hunt independently without seeing rivals' words until the buzzer, when all word lists are revealed and any word found by 2+ players cancels out — rewarding deep 3D paths (`◆3D`, `★deep`) and rare vocabulary.
- **Communal Blitz (Communal Shared Board):** Fast, frantic first-writer-wins race. The instant anyone finds a word, it locks out for everyone else and appears in the shared found list badged with the finder's color, turning the cube into a live territory scramble.

**Explicitly NOT synced:** 3D camera orbit/zoom/snap (`view/controls.js`), peel slider state (`view/effects.js`), in-progress letter selection/typing previews (`Selection` / `onTyping`), voice recognition transcripts (`input/speech.js`), and local themes/reduced-motion preferences.

---

## 2. Codebase Readiness Audit

| Area                          | Current State in `games/troggle/`                                                                                                                                                                                                                                  | Readiness & Gaps                                                                                                                                                                                                                                             |
| :---------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Architecture**              | Clean MVC split: `js/core/game.js` (`Game` `EventTarget`, zero DOM/Three.js), `js/core/board.js`, `js/core/boardsource.js` + `js/workers/dict.worker.js`, `js/ui/hud.js`, `js/ui/results.js`, `js/main.js` bootstrap exposing `globalThis.troggle`.                | **High.** Single input funnel (`game.submitWord()`) makes intercepting word claims straightforward.                                                                                                                                                          |
| **Game Modes & URL Settings** | `js/urlSettings.js` + `js/main.js` manage `?classic=1`, `?size=3..6`, `?adjacency=corner\|edge\|face`, `?duration=0\|90\|180\|300\|600`, `?seed=<hex\|troggle:...>`, plus `?mode=classic`. `urlSettings.write()` preserves unrelated params (`?room=`, `?theme=`). | **Minor gap:** `shouldAutostart()` (`js/main.js:80`) already checks `p.has('room')`, which currently starts a solo round immediately with a random seed before the room SDK delivers `applyRoomConfig`. Must wait in loading state when `?room=` is present. |
| **RNG & Determinism**         | `js/core/rng.js` (`mulberry32`, `hashString`, `shuffle`) + `js/core/board.js` (`generateBoard`) drive dice rolls (`rollDice`) and all 12 quality-gate retries from a single 32-bit `mulberry32(seed >>> 0)` stream.                                                | **Ready.** Zero `Math.random()` in board generation or solving. Only `giveHint()` (`js/main.js:509`) uses `Math.random()`, and hints should be disabled in competitive multiplayer rooms. Room `u64` seed maps cleanly via `seed >>> 0`.                     |
| **Timer & Pause**             | `Game` (`js/core/game.js`) uses local `Date.now()` (`opts.now`), a 3s `COUNTDOWN`, and `visibilitychange` (`js/main.js:783`) auto-pauses on tab blur.                                                                                                              | **Gap:** Multiplayer needs a shared `round:start` clock anchor (`startedAt`) and must suppress local pause (`pauseGame()`), tab-blur auto-pause, and post-round `game.resume()`.                                                                             |
| **Local 2P / AI Hooks**       | None; strictly single-player (`Game.found` is a single `Map`).                                                                                                                                                                                                     | Need `claimedByOther` tracking in `Game` (for Blitz) and a multiplayer standings/cancellation table in `js/ui/results.js`.                                                                                                                                   |
| **CSP / Origin**              | Served from `games.cognotik.com/games/troggle/index.html`; no `<meta http-equiv="Content-Security-Policy">` tag; `<cognotik-game-bar>` already loaded deferred. Three.js loads via import map from `unpkg.com`.                                                    | **Ready.** Same-origin `/api/mp/*` and `/ws/mp/*` require zero CSP or CORS changes.                                                                                                                                                                          |

---

## 3. Multiplayer Modes & Rules

### Mode 1: Classic Boggle (`classic-boggle`, Default)

- **Start:** Host clicks **Start Round** (or auto-starts when ≥ 2 players are ready). Host emits `round:start` with `{ roundId, seed, duration, countdownMs: 3000 }`. All clients build the identical board in `dict.worker.js` and start their countdown.
- **Play:** Players submit words locally via `game.submitWord()`. Words stay private during play; clients emit throttled `score:heartbeat` events (at most every 1.5s on score change) so rivals see live word counts and raw scores. Hints (`H` / `#btn-hint`) are disabled.
- **Finish & Scoring:** When the round timer hits 0, each client immediately emits `round:submit` containing its normalized `words` array. After all active players submit (or a 5s grace timeout), every client deterministically tallies results:
  1. Any word present in ≥ 2 players' lists is marked **cancelled (0 pts)**.
  2. Unique words are scored locally via `board.words.get(word).score.total` (guaranteed identical because every client solved the same `seed`).
  3. **Winner:** Highest unique score → tie-breaker: highest single unique word score → earliest `round:submit` `seq`.

### Mode 2: Communal Blitz (`communal-blitz`)

- **Start:** Same `round:start` handshake as Classic Boggle. Supports timed rounds (`90`–`600`s) or untimed (`duration: 0`, play until host ends or all words found).
- **Play:** When `game.submitWord()` validates a word locally (not yet in `game.found` or `claimedByOther`), the adapter sends `word:claim` with `claimKey: "r<roundId>:word:<word>"`.
  - **Accepted (broadcast with `seq`):** First claimant receives points (`score.total`), celebration FX (`view.celebrate(path)`), and the word is added to every player's `#found-list` tagged with the claimant's name/color pill.
  - **Rejected (`409 already_claimed`):** Client rolls back optimistic UI (if any) and shows a grey toast (`"Claimed by Alex!"`).
- **Finish:** Timer expiry (or host `round:end` in untimed mode) opens `#results` with final standings sorted by claimed points (tie-breaker: most words claimed).

---

## 4. Room Settings, Determinism & URL Format

`getSettings()` serializes Troggle's existing URL schema (`js/urlSettings.js`), excluding local-only preferences (`theme`, `reducedMotion`, `speechLang`):

```json
{
  "classic": false,
  "size": 4,
  "adjacency": "corner",
  "duration": 180
}
```

- **Duration guardrail:** In `classic-boggle`, `duration: 0` (Unlimited) is coerced to `180` so timed Boggle always terminates.
- **Seed fairness:** The server generates a 64-bit room `seed` on `POST /api/mp/rooms` (and the host derives a fresh 32-bit `roundSeed` via `randomSeed()` for rematches). Passing `seed: Number(BigInt(roomSeed) & 0xffffffffn)` into `requestBoard({ size, adjacency, classic, depth, seed })` feeds `mulberry32(seed >>> 0)` inside `generateBoard()`, producing bit-identical `letters`, `grid`, and pre-solved `words` maps across every browser.
- **Example share URL:**  
  `https://games.cognotik.com/games/troggle/?size=4&adjacency=corner&duration=180&room=k4x9m2-7p2q8r`  
  _(Classic 2D variant: `...?classic=1&size=4&duration=180&room=k4x9m2-7p2q8r`)_

---

## 5. Event Bus Protocol

All events flow over `/ws/mp/rooms/:roomId` using the standard flat envelope (`{ seq, ts, senderId, type, claimKey?, payload }`). `turnMode` is `false`.

| Event `type`      | Direction               | `claimKey`             | Payload JSON                                                                 | Rate / Frequency                                      |
| :---------------- | :---------------------- | :--------------------- | :--------------------------------------------------------------------------- | :---------------------------------------------------- |
| `round:start`     | Host → Room             | `round:<roundId>`      | `{ "roundId": 1, "seed": 2402402987, "duration": 180, "countdownMs": 3000 }` | Once per round                                        |
| `word:claim`      | Player → Room (Blitz)   | `r<roundId>:w:<word>`  | `{ "roundId": 1, "word": "quartz", "pts": 11 }`                              | Burst ≤ 3/sec (human typing)                          |
| `score:heartbeat` | Player → Room (Classic) | `null`                 | `{ "roundId": 1, "count": 14, "rawScore": 42 }`                              | ≤ 0.67 Hz (1.5s throttle, on change)                  |
| `round:submit`    | Player → Room (Classic) | `r<roundId>:sub:<uid>` | `{ "roundId": 1, "words": ["quartz","stone",...], "rawScore": 42 }`          | Once at timer expiry (≤ 3.5 KB; chunk if > 350 words) |
| `round:end`       | Host → Room             | `r<roundId>:end`       | `{ "roundId": 1, "reason": "host_ended" }`                                   | Optional (untimed Blitz early finish)                 |

**Reconnect & Replay (`?since=seq`):**

1. The client persists `lastSeq` in memory per session; on reconnect, `js/multiplayer.js` requests `/ws/mp/rooms/:roomId?since=<lastSeq>`.
2. Replayed `round:start` rebuilds the seeded board in `dict.worker.js` and computes remaining time from `event.ts + countdownMs + duration * 1000 - Date.now()` so late joiners or refreshed tabs land on the exact live clock without drifting.
3. Replayed `word:claim` events rebuild `claimedByOther` and the shared `#found-list` in monotonic `seq` order; replayed `round:submit` events reconstruct the Classic Boggle cancellation table if reconnecting during results.

---

## 6. Client Integration Plan

### Files to Add / Modify

1. **Add `js/multiplayer.js`** (~140 lines): Self-contained adapter registering `window.CognotikMultiplayer`, handling both modes, Classic Boggle duplicate cancellation, throttled heartbeats, and clock offset sync.
2. **Modify `js/core/game.js`**: Add optional `mpMode` flag, `startAt(board, playStartMs)` for synchronized countdown/timer, and `blockedWords: Map<string, string>` (word → claimant `uid`) returning a new `REASON.CLAIMED_BY_OTHER` in `submitWord()`.
3. **Modify `js/main.js`**:
   - Guard `shouldAutostart()`: if `new URLSearchParams(location.search).has('room')`, skip immediate solo `newRound()` and show `hud.setLoading(true, 'Joining room…')` until `applyRoomConfig` fires.
   - Disable `pauseGame()`, `visibilitychange` auto-pause, `giveHint()`, and `#btn-resume` while in an active multiplayer room.
   - Export/wire `newRound`, `game`, `hud`, `settings`, and `view` into `initMultiplayer(...)`.
4. **Modify `js/ui/hud.js`, `js/ui/results.js`, `css/style.css`**:
   - Add a slim `#mp-roster-strip` directly under `.topbar` (never overlapping `<cognotik-game-bar>` top-left clearance `--cognotik-safe-left` or `--cognotik-bar-height`) styled with existing ThemeCAD tokens (`--bg2`, `--line`, `--fg`, `--accent`).
   - Tag `#found-list` entries in Blitz with a 2-letter/color claimant pill.
   - Extend `showResults()` with a `#res-mp-standings` table showing rank, player name, unique/claimed score, and (in Classic Boggle) struck-through cancelled duplicate words.

### Adapter Registration Sketch (`js/multiplayer.js`)

```js
export function initMultiplayer({ game, hud, view, settings, startSeededRound }) {
  if (!window.CognotikMultiplayer) return;

  window.CognotikMultiplayer.registerGame({
    gameId: 'troggle',
    modes: [
      {
        id: 'classic-boggle',
        label: 'Classic Boggle (Duplicates Cancel)',
        minPlayers: 2,
        maxPlayers: 8,
      },
      {
        id: 'communal-blitz',
        label: 'Communal Blitz (First Claim Wins)',
        minPlayers: 2,
        maxPlayers: 8,
      },
    ],
    getSettings: () => ({
      classic: !!settings.classic,
      size: settings.size,
      adjacency: settings.classic ? 'corner' : settings.adjacency,
      duration: settings.duration || 180,
    }),
    applyRoomConfig: async ({ settings: roomCfg, seed, mode, isHost }) => {
      mpState.active = true;
      mpState.mode = mode;
      mpState.isHost = isHost;
      Object.assign(settings, roomCfg);
      if (mode === 'classic-boggle' && settings.duration <= 0) settings.duration = 180;
      const seed32 = Number(BigInt(seed) & 0xffffffffn);
      await startSeededRound({ ...settings, seed: seed32, mpMode: mode, syncUrl: false });
    },
    onEvent: (ev) => {
      if (ev.type === 'round:start') handleRoundStart(ev);
      else if (ev.type === 'word:claim') handleWordClaim(ev);
      else if (ev.type === 'score:heartbeat') hud.updateRivalScore(ev.senderId, ev.payload);
      else if (ev.type === 'round:submit') handleRoundSubmit(ev);
      else if (ev.type === 'round:end') game.end();
    },
    onPresence: (players) => hud.renderMultiplayerRoster(players),
  });
}
```

---

## 7. Edge Cases & Verification

- **Simultaneous word claims (Communal Blitz):** Two players type `QUARTZ` within 50 ms. Both validate locally and send `word:claim` with `claimKey: "r1:w:quartz"`. The server broadcasts the winner's event and returns `409 already_claimed` to the loser; the loser's adapter does not award points until the server echoes the claim (or rolls back optimistic UI on `409`) and toasts `"Claimed by <Name>"`.
- **Disconnects & mid-round reconnect:** A player who refreshes mid-round reconnects with `?since=0`, replays `round:start` (rebuilding the identical cube from `seed` and syncing remaining time from `event.ts`) and all prior `word:claim` events. In Classic Boggle, a disconnected player who fails to send `round:submit` within the 5s post-buzzer grace window is scored as DNF (`0` pts) so the room never stalls.
- **Host leaving:** During an active timed round, gameplay continues uninterrupted because every client runs its own local timer and scoring. Between rounds, the SDK promotes the next longest-connected player (lowest seat index) to host so they can trigger the next `round:start` rematch.
- **Single-player offline isolation:** `js/multiplayer.js` is a no-op when `window.CognotikMultiplayer` is absent and `?room=` is not in the URL. Zero network requests are made in solo play, preserving 100% anonymous, offline-capable gameplay and existing local `troggle.stats` tracking (multiplayer rounds skip solo `recordRound()` personal-best pollution or tag entries separately).
- **2-Player Playwright E2E Verification Plan:**
  1. Reuse `games/troggle/e2e/fixtures/demoHarness.ts` (`waitForPlaying`, Three.js vendor route) against a local Rust server (`cargo run`) with mocked test auth cookies for two isolated `browser.newContext()` sessions (Host + Guest).
  2. **Shared board determinism:** Host creates a `classic-boggle` room (`size=4`, `duration=90`), Guest navigates to the invite URL (`?size=4&duration=90&room=...`). Assert `window.troggle.board.letters` and `window.troggle.seed` are strictly equal on both pages.
  3. **Classic Boggle duplicate cancellation:** Both players submit a common word from `window.troggle.board.words` plus one unique word each, then trigger timer expiry. Assert both `#results` dialogs cancel the shared word and award points only for unique words.
  4. **Communal Blitz `claimKey` race:** Start a `communal-blitz` room, fire `Promise.all([hostSubmit(word), guestSubmit(word)])` on the same word. Assert exactly one player receives points, the other receives the "Claimed by…" toast, and both `#found-list` elements show the single winning entry.
  5. **Reconnect replay:** Reload Guest mid-round and assert the same cube, remaining clock, and previously claimed words are restored without errors.
