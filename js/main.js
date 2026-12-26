/**
 * main.js — bootstrap. Wires modules together and owns nothing (idea.md §8).
 *
 *   input/* → game.js (single source of truth) → events → view/* + ui/*
 */

import { Game, STATE, REASON, normaliseWord } from './core/game.js';
import { Selection } from './core/selection.js';
import { Grid } from './core/grid.js';
import { findPath } from './core/solver.js';
import { encodeSeed, parseSeed, dailySeed, defaultMinWordLength } from './core/board.js';
import { hexToSeed, seedToHex } from './core/rng.js';
import { requestBoard } from './core/boardsource.js';

import { View } from './view/renderer.js';
import { attachPicker } from './input/picker.js';
import { KeyboardPlay } from './input/keyboard.js';
import { Speech, variantsFor } from './input/speech.js';

import { Hud } from './ui/hud.js';
import { toast } from './ui/toasts.js';
import { showResults } from './ui/results.js';
import {
  DEFAULTS,
  loadSettings,
  saveSettings,
  recordRound,
  openLobby,
  getBestScore,
} from './ui/settings.js';
import { themes, applyTheme } from '../themes.js';
import { createThemeSync } from './color/themeSync.js';
import { createUrlSettings, parsers } from './urlSettings.js';
import { initMultiplayer } from './multiplayer.js';
import { createDifficultySync, DEFAULT_DIFFICULTY, normalizeDifficulty } from './difficultySync.js';
import { getDifficultyConfig } from './difficultyConfig.js';

const VALID_DURATIONS = new Set([0, 90, 120, 150, 180, 195, 210, 240, 270, 300, 330, 360, 600]);
const urlSettings = createUrlSettings({
  schema: {
    difficulty: {
      default: DEFAULT_DIFFICULTY,
      parse: (raw) => normalizeDifficulty(raw),
      serialize: (v) => (v && v !== DEFAULT_DIFFICULTY ? v : null),
    },
    classic: {
      default: DEFAULTS.classic,
      parse: parsers.bool,
      serialize: (v) => (v ? '1' : null),
    },
    size: {
      default: DEFAULTS.size,
      parse: parsers.int(3, 6, DEFAULTS.size),
    },
    adjacency: {
      default: DEFAULTS.adjacency,
      parse: parsers.enumOf(['corner', 'edge', 'face'], DEFAULTS.adjacency),
    },
    duration: {
      default: DEFAULTS.duration,
      parse: (raw) => {
        const n = Number.parseInt(raw, 10);
        return VALID_DURATIONS.has(n) ? n : DEFAULTS.duration;
      },
    },
    seed: {
      default: '',
      parse: (raw) => {
        const trimmed = String(raw || '').trim();
        if (!trimmed) return '';
        if (parseSeed(trimmed)) return trimmed;
        const num = hexToSeed(trimmed);
        return num === null ? '' : seedToHex(num);
      },
    },
  },
});

function hasClassicModeAlias() {
  try {
    const mode = new URLSearchParams(window.location.search).get('mode');
    return mode === 'classic';
  } catch {
    return false;
  }
}

function hasRoomParam() {
  try {
    return new URLSearchParams(window.location.search).has('room');
  } catch {
    return false;
  }
}

function shouldAutostart() {
  try {
    const p = new URLSearchParams(window.location.search);
    return p.get('autostart') === '1' || p.get('autostart') === 'true' || p.has('seed');
  } catch {
    return false;
  }
}

function resolveUrlState(rawUrl) {
  let classic = Boolean(rawUrl.classic || hasClassicModeAlias());
  let size = rawUrl.size;
  let adjacency = rawUrl.adjacency;
  let seedNum = undefined;
  let urlSeed = '';
  let seedHasBoardMeta = false;
  if (rawUrl.seed) {
    const parsed = parseSeed(rawUrl.seed);
    if (parsed) {
      classic = !!parsed.classic;
      size = parsed.size;
      adjacency = parsed.adjacency;
      seedNum = parsed.seed;
      urlSeed = encodeSeed(parsed);
      seedHasBoardMeta = true;
    } else {
      const num = hexToSeed(rawUrl.seed);
      if (num !== null) {
        seedNum = num;
        urlSeed = seedToHex(num);
      }
    }
  }
  if (classic) {
    size = size === 5 ? 5 : 4;
    adjacency = 'corner';
  }
  return {
    classic,
    size,
    adjacency,
    duration: rawUrl.duration,
    seed: seedNum,
    urlSeed,
    seedHasBoardMeta,
  };
}

const canvas = document.getElementById('board');
const settings = loadSettings();
let bootSeed = undefined;
let activeUrlSeed = '';
const initialUrlParams = (() => {
  try {
    return new URLSearchParams(window.location.search);
  } catch {
    return new URLSearchParams();
  }
})();
let hasExplicitBoardUrl = initialUrlParams.has('size') || initialUrlParams.has('adjacency');
const hasExplicitDurationUrl = initialUrlParams.has('duration');

if (urlSettings.hasAny() || hasClassicModeAlias()) {
  const fromUrl = resolveUrlState(urlSettings.read());
  if (fromUrl.seedHasBoardMeta) {
    hasExplicitBoardUrl = true;
  }
  if (initialUrlParams.has('classic') || hasClassicModeAlias() || fromUrl.seedHasBoardMeta) {
    settings.classic = fromUrl.classic;
  }
  if (initialUrlParams.has('size') || fromUrl.seedHasBoardMeta) {
    settings.size = fromUrl.size;
  }
  if (initialUrlParams.has('adjacency') || fromUrl.seedHasBoardMeta) {
    settings.adjacency = fromUrl.adjacency;
  }
  if (hasExplicitDurationUrl) {
    settings.duration = fromUrl.duration;
  }
  if (settings.classic) {
    settings.size = settings.size === 5 ? 5 : 4;
    settings.adjacency = 'corner';
  }
  bootSeed = fromUrl.seed;
  activeUrlSeed = fromUrl.urlSeed;
}

function syncUrl(seedValue = '') {
  activeUrlSeed = seedValue || '';
  urlSettings.write({
    difficulty: activeDifficulty ? activeDifficulty.id : DEFAULT_DIFFICULTY,
    classic: !!settings.classic,
    size: settings.size,
    adjacency: settings.classic ? DEFAULTS.adjacency : settings.adjacency,
    duration: settings.duration,
    seed: activeUrlSeed,
  });
}
const prefersReduced =
  settings.reducedMotion ||
  (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);

const view = new View(canvas, { reducedMotion: prefersReduced });
const game = new Game({ duration: settings.duration });
const hud = new Hud(document);

let board = null;
let selection = null;
let speech = null;
let keyboardPlay = null;
let previewTimer = null;
let hintTimer = null;
let mp = null;
let hintsUsed = 0;
let isBooted = false;
let activeDifficultyConfig = getDifficultyConfig(DEFAULT_DIFFICULTY);
let activeDifficulty = activeDifficultyConfig;

function updateHintHud() {
  const max = activeDifficultyConfig.maxHints;
  const remaining = Number.isFinite(max) ? Math.max(0, max - hintsUsed) : Infinity;
  hud.setHintBudget({ remaining, max });
}

function applyGameDifficulty(cfg, info, source) {
  activeDifficultyConfig = cfg;
  activeDifficulty = info;
  settings.difficulty = info.id;

  const shouldApplyPreset =
    source === 'game' ||
    source === 'bar' ||
    source === 'storage' ||
    (source === 'url' && !hasExplicitBoardUrl) ||
    (source === 'boot' && info.id !== DEFAULT_DIFFICULTY && !hasExplicitBoardUrl);

  if (shouldApplyPreset) {
    settings.size = settings.classic ? cfg.classicSize : cfg.size;
    if (!settings.classic) settings.adjacency = cfg.adjacency;
  }

  const shouldApplyDuration =
    source === 'game' ||
    source === 'bar' ||
    source === 'storage' ||
    (source === 'url' && !hasExplicitDurationUrl) ||
    (source === 'boot' && info.id !== DEFAULT_DIFFICULTY && !hasExplicitDurationUrl);

  if (shouldApplyDuration) {
    settings.duration = cfg.duration;
  }

  hud.setDifficulty(info);
  updateHintHud();

  const welcomeDiffEl = document.getElementById('welcome-difficulty');
  if (welcomeDiffEl && welcomeDiffEl.value !== info.id) {
    welcomeDiffEl.value = info.id;
  }
  const lobbyDiffEl = document.getElementById('set-difficulty');
  if (lobbyDiffEl && lobbyDiffEl.value !== info.id) {
    lobbyDiffEl.value = info.id;
  }

  if (!isBooted) return;

  if (source === 'game' || source === 'bar' || source === 'storage') {
    saveSettings(settings);
    syncUrl(activeUrlSeed);
  }

  if (isWelcomeVisible()) {
    renderWelcomeState();
  } else if (
    (source === 'bar' || source === 'storage') &&
    (game.state === STATE.PLAYING || game.state === STATE.PAUSED || game.state === STATE.COUNTDOWN)
  ) {
    toast(`Difficulty: ${info.label} (applies next round)`, 'grey');
  }
}

const difficultySync = createDifficultySync({
  onApply(info, { source }) {
    const cfg = getDifficultyConfig(info.id);
    applyGameDifficulty(cfg, info, source);
  },
});

const welcomeDiffSelect = document.getElementById('welcome-difficulty');
if (welcomeDiffSelect) {
  difficultySync.populateSelect(welcomeDiffSelect);
  welcomeDiffSelect.addEventListener('change', () => {
    difficultySync.set(welcomeDiffSelect.value);
  });
}

view.start();
// ------------------------------------------------------------------ themes

function populateThemeSelect() {
  const select = document.getElementById('set-theme');
  if (!select) return;
  select.innerHTML = '';
  const autoOpt = document.createElement('option');
  autoOpt.value = 'auto';
  autoOpt.textContent = 'Auto (System)';
  select.appendChild(autoOpt);
  for (const t of themes) {
    const opt = document.createElement('option');
    opt.value = t.id;
    opt.textContent = t.label;
    select.appendChild(opt);
  }
}
populateThemeSelect();

// Migrate legacy theme stored inside troggle.settings JSON when cognotik:theme is absent
try {
  if (
    !localStorage.getItem('cognotik:theme') &&
    settings.theme &&
    settings.theme !== 'system' &&
    settings.theme !== 'auto'
  ) {
    localStorage.setItem('troggle.legacyTheme', settings.theme);
    const cleaned = { ...settings };
    delete cleaned.theme;
    saveSettings(cleaned);
  }
} catch {
  /* storage unavailable */
}

const themeSync = createThemeSync({
  gameId: 'troggle',
  themes,
  legacyStorageKeys: ['troggle.legacyTheme', 'troggle-theme'],
  onApply(themeId, info) {
    applyTheme(themeId);
    const entry = themes.find((t) => t.id === themeId);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme && entry?.swatches?.canvas) {
      metaTheme.content = entry.swatches.canvas;
    }
    view.setTheme(themeId, info.scheme === 'light');
    settings.theme = info.choice;
    const select = document.getElementById('set-theme');
    if (select && select.value !== info.choice) {
      select.value = select.querySelector(`option[value="${info.choice}"]`) ? info.choice : themeId;
    }
  },
});

function cycleTheme() {
  const order = ['auto', ...themes.map((t) => t.id)];
  const current = themeSync.getChoice();
  const idx = order.indexOf(current);
  const nextId = order[(idx + 1) % order.length];
  themeSync.select(nextId);
  const entry = themes.find((t) => t.id === nextId);
  toast(entry ? entry.label : 'Auto (System)', 'grey');
}

document.getElementById('btn-theme')?.addEventListener('click', cycleTheme);

// ------------------------------------------------------------------ board

async function newRound(opts = {}) {
  hideWelcome();
  hidePause();
  if (opts.classic != null) settings.classic = !!opts.classic;
  if (opts.size != null) settings.size = opts.size;
  if (opts.adjacency != null) settings.adjacency = opts.adjacency;
  if (settings.classic) {
    settings.size = settings.size === 5 ? 5 : 4;
    settings.adjacency = 'corner';
  }
  if (opts.syncUrl !== false) {
    const nextUrlSeed =
      opts.urlSeed !== undefined ? opts.urlSeed : opts.seed != null ? seedToHex(opts.seed) : '';
    syncUrl(nextUrlSeed);
  }
  const isClassic = !!settings.classic;
  const targetSize = opts.size ?? settings.size;
  const minWordLength =
    opts.minWordLength ??
    Math.max(activeDifficultyConfig.minWordLength, defaultMinWordLength(targetSize));
  hud.setLoading(true, isClassic ? 'Shaking the letter tray…' : 'Rolling the cube…');
  hud.reset();
  hintsUsed = 0;
  updateHintHud();
  view.setPath([], null);
  let data;
  try {
    data = await requestBoard({
      size: targetSize,
      adjacency: isClassic ? 'corner' : (opts.adjacency ?? settings.adjacency),
      classic: isClassic,
      depth: isClassic ? 1 : targetSize,
      seed: opts.seed,
      minWordLength,
      vowelRange: activeDifficultyConfig.vowelRange,
    });
  } catch (err) {
    console.error(err);
    hud.setLoading(true, 'Could not build a board 😕');
    return;
  }

  const depth = data.depth ?? (data.classic ? 1 : data.size);
  const grid = new Grid(data.size, data.letters, data.adjacency, depth);
  board = {
    ...data,
    depth,
    classic: !!data.classic || depth === 1,
    grid,
    words: data.words ? new Map(data.words) : null,
    minWordLength: data.minWordLength ?? defaultMinWordLength(data.size),
  };

  selection = new Selection(grid);
  selection.addEventListener('change', onSelectionChange);

  view.setBoard(grid);
  attachPicker(view, selection);
  keyboardPlay?.dispose();
  keyboardPlay = new KeyboardPlay(view, selection, {
    announce: (m) => hud.announce(m),
    submit: submitSelection,
  });

  hud.setBoard(board);
  hud.setSrMirror(grid);
  game.duration = opts.duration != null ? opts.duration : settings.duration;
  if (opts.phaseStartMs != null) {
    game.startAt(board, {
      phaseStartMs: opts.phaseStartMs,
      countdown: opts.countdown ?? 3,
      duration: game.duration,
    });
  } else {
    game.countdown = 3;
    game.start(board);
  }
  hud.setLoading(false);
  view.frame();
}

// -------------------------------------------------------------- selection

function onSelectionChange(e) {
  const { path, rejected } = e.detail;
  clearPreview();
  clearHint();
  view.setPath(path, selection.legal());
  hud.setChips(path.map((i) => board.grid.letterAt(i)));
  hud.setInput('');
  hud.setInputStatus(null);
  if (rejected) {
    hud.shake();
    view.flash(rejected);
  }
}

function submitSelection() {
  if (!selection || selection.path.length === 0) return;
  const path = selection.path.slice();
  const res = game.submitWord('', path);
  if (!res.ok) hud.shake();
  selection.clear();
  return res;
}

function submitTyped() {
  const raw = hud.inputValue();
  if (selection && selection.path.length) return submitSelection();
  const word = normaliseWord(raw);
  if (!word) return;
  const res = game.submitWord(word);
  if (res.ok) {
    hud.setInput('');
    hud.setInputStatus(null);
    hud.setChips([]);
    view.setPath([], null);
  } else {
    hud.selectInput();
  }
  return res;
}

/** Live typing highlight (§4.2): green = word, amber = path only, grey = nothing. */
function onTyping(raw) {
  if (!board) return;
  const word = normaliseWord(raw);
  if (selection && selection.path.length) selection.clear({ silent: true });
  const highlightMode = activeDifficultyConfig.liveWordHighlight;
  if (word.length < 2 || highlightMode === 'none') {
    hud.setInputStatus(null);
    view.setPath([], null);
    hud.setChips([]);
    return;
  }
  const path = findPath(board.grid, word);
  const isWord = highlightMode === 'full' && !!(board.words && board.words.has(word));
  hud.setInputStatus(path ? (isWord ? 'is-word' : 'is-path') : 'is-none');
  view.setPath(path ?? [], null);
  hud.setChips(path ? path.map((i) => board.grid.letterAt(i)) : []);
}

// ------------------------------------------------------------ game events

game.addEventListener('tick', (e) => {
  const { state, remaining, elapsed } = e.detail;
  if (state === STATE.COUNTDOWN) hud.setCountdown(Math.ceil(remaining));
  else hud.setTimer(remaining, elapsed);
});

game.addEventListener('state', (e) => {
  const { to } = e.detail;
  hud.setState(to);
  if (to === STATE.PLAYING) {
    hud.setCountdown(null);
    hud.focusInput();
  }
  if (to === STATE.RESULTS) {
    speech?.stop();
    selection?.clear();
  }
});

game.addEventListener('word', (e) => {
  const { word, score, path, replayed } = e.detail;
  const claimant = mp?.onLocalWord(e.detail) || null;
  hud.setScore(game.score, !replayed);
  hud.addFound(e.detail, claimant);
  if (!replayed) {
    toast(`+${score.total} ${word.toUpperCase()}`, 'good', badges(score));
    hud.announce(`${word}, ${score.total} points.`);
    view.celebrate(path);
    hud.setInput('');
    hud.setInputStatus(null);
    hud.setChips([]);
    view.setPath([], null);
  }
});

game.addEventListener('miss', (e) => {
  const { reason, word, claimant } = e.detail;
  const isGrey = reason === REASON.ALREADY_FOUND || reason === REASON.CLAIMED_BY_OTHER;
  toast(missText(reason, word, claimant), isGrey ? 'grey' : 'warn');
  hud.shake();
});

game.addEventListener('end', (e) => {
  const results = e.detail;
  hud.setTimer(game.duration <= 0 ? Infinity : 0, results.duration);
  if (mp?.isActive()) {
    const mpData = mp.onGameEnd();
    showResults(results, {
      onAgain: () => mp.requestRematch(),
      onReplay: (path) => preview(path, 2200),
      mp: mpData,
    });
    return;
  }
  recordRound(results);
  showResults(results, {
    onAgain: () => newRound({ seed: undefined }),
    onResume: () => {
      game.resume();
      hud.focusInput();
    },
    onLobby: () => lobby(),
    onReplay: (path) => preview(path, 2200),
  });
});

function badges(score) {
  const b = [];
  if (score.layerBonus) b.push(`▲${score.layerBonus}`);
  if (score.volumeBonus) b.push('◆3D');
  if (score.interior) b.push('★deep');
  return b.join(' ');
}

function missText(reason, word, claimant) {
  switch (reason) {
    case REASON.NOT_A_WORD:
      return 'not a word';
    case REASON.NO_PATH:
      return 'not on the cube';
    case REASON.ALREADY_FOUND:
      return 'already found';
    case REASON.CLAIMED_BY_OTHER:
      return claimant?.name ? `claimed by ${claimant.name}` : 'already claimed';
    case REASON.TOO_SHORT:
      return `${game.minWordLength}+ letters`;
    case REASON.BAD_PATH:
      return 'broken path';
    default:
      return word ? 'nope' : 'empty';
  }
}

// ------------------------------------------------------------- previewing

function preview(path, ms = 1600) {
  clearPreview();
  view.setPath(path, null);
  hud.setChips(path.map((i) => board.grid.letterAt(i)));
  previewTimer = setTimeout(() => {
    previewTimer = null;
    view.setPath(selection ? selection.path : [], selection?.legal() ?? null);
    hud.setChips((selection?.path ?? []).map((i) => board.grid.letterAt(i)));
  }, ms);
}
function clearPreview() {
  if (previewTimer) {
    clearTimeout(previewTimer);
    previewTimer = null;
  }
}
function clearHint() {
  if (hintTimer) {
    clearTimeout(hintTimer);
    hintTimer = null;
  }
  view.setHint(-1);
}
function giveHint() {
  if (mp?.isActive()) return;
  if (game.state !== STATE.PLAYING || !board) return;
  const maxHints = activeDifficultyConfig.maxHints;
  if (maxHints === 0) {
    toast(`Hints disabled on ${activeDifficulty.label}`, 'grey');
    return;
  }
  if (Number.isFinite(maxHints) && hintsUsed >= maxHints) {
    toast('No hints remaining', 'grey');
    return;
  }
  if (!board.words || board.words.size === 0) {
    toast('No dictionary hints available', 'grey');
    return;
  }
  const hintMs = activeDifficultyConfig.hintDurationMs || 4000;
  clearHint();
  // If letters are already selected, hint the next cube along a matching unfound word
  if (selection && selection.path.length > 0) {
    const selPath = selection.path;
    const candidates = [];
    for (const [w, entry] of board.words) {
      if (game.found.has(w)) continue;
      if (entry.path && entry.path.length > selPath.length) {
        let match = true;
        for (let i = 0; i < selPath.length; i++) {
          if (entry.path[i] !== selPath[i]) {
            match = false;
            break;
          }
        }
        if (match) candidates.push({ word: w, entry, nextIdx: entry.path[selPath.length] });
      }
    }
    if (candidates.length > 0) {
      candidates.sort((a, b) => a.word.length - b.word.length);
      const pick = candidates[0];
      const nextLetter = board.grid.letterAt(pick.nextIdx);
      hintsUsed++;
      updateHintHud();
      view.setHint(pick.nextIdx);
      view.flash(pick.nextIdx);
      toast(`Hint: next letter is "${nextLetter}" (${pick.word.length} letters)`, 'good');
      hud.announce(`Hint: next letter is ${nextLetter}`);
      hintTimer = setTimeout(clearHint, hintMs);
      return;
    } else {
      toast('No unfound words extend this path', 'grey');
      return;
    }
  }
  // Otherwise hint the first letter of an unfound word
  const unfound = [];
  for (const [w, entry] of board.words) {
    if (!game.found.has(w)) unfound.push({ word: w, entry });
  }
  if (unfound.length === 0) {
    toast('All words found!', 'good');
    return;
  }
  unfound.sort((a, b) => a.word.length - b.word.length);
  const pool = activeDifficultyConfig.hintPreferShort
    ? unfound.slice(0, Math.max(1, Math.min(10, Math.ceil(unfound.length / 3))))
    : unfound;
  const chosen = pool[Math.floor(Math.random() * pool.length)];
  const startIdx = chosen.entry.path[0];
  const startLetter = board.grid.letterAt(startIdx);
  hintsUsed++;
  updateHintHud();
  view.setHint(startIdx);
  view.flash(startIdx);
  toast(`Hint: starts with "${startLetter}" (${chosen.word.length} letters)`, 'good');
  hud.announce(`Hint: starts with ${startLetter}, ${chosen.word.length} letters`);
  hintTimer = setTimeout(clearHint, hintMs);
}

// -------------------------------------------------------------- HUD wiring

hud.bind({
  onSubmit: submitTyped,
  onClear: () => {
    selection?.clear();
    clearHint();
    hud.setInput('');
    hud.setInputStatus(null);
    view.setPath([], null);
    hud.setChips([]);
  },
  onType: onTyping,
  onReplay: (entry) => preview(entry.path),
  onMenu: () => lobby(),
  onPause: () => togglePause(),
  onHelp: () => toggleHelp(),
  onMic: () => toggleMic(),
  onPeel: (v) => view.effects.setPeel(v),
  onSnap: (which) => view.controls.snap(which),
  onHint: () => giveHint(),
  onEnd: () => {
    if (mp?.isActive()) {
      mp.requestEndRound();
      return;
    }
    if (
      game.state === STATE.PLAYING ||
      game.state === STATE.COUNTDOWN ||
      game.state === STATE.PAUSED
    ) {
      hidePause();
      game.end();
    }
  },
});

// ------------------------------------------------------------------ speech

function toggleMic() {
  if (!Speech.supported) {
    toast('no speech api here', 'grey');
    return;
  }
  if (!speech) {
    speech = new Speech({ lang: settings.speechLang });
    speech.addEventListener('state', (e) => hud.setMic(e.detail.state));
    speech.addEventListener('interim', (e) => onTyping(e.detail.text));
    speech.addEventListener('final', (e) => {
      for (const token of e.detail.tokens) {
        let done = false;
        for (const v of variantsFor(token)) {
          if (v.length < game.minWordLength) continue;
          const res = game.submitWord(v);
          if (res.ok) {
            done = true;
            break;
          }
        }
        if (!done) game.submitWord(token);
      }
      hud.setInput('');
      hud.setInputStatus(null);
      hud.setChips([]);
      view.setPath([], null);
    });
  }
  speech.toggle();
}
if (!Speech.supported) hud.hideMic();

// --------------------------------------------- welcome, pause & help modals

const welcomeOverlay = document.getElementById('overlay-welcome');
const welcomeSigBtn = document.getElementById('welcome-mode-signature');
const welcomeClsBtn = document.getElementById('welcome-mode-classic');
const welcomeDesc = document.getElementById('welcome-mode-desc');
const welcomeSizes = document.getElementById('welcome-sizes');
const welcomeBest = document.getElementById('welcome-best');
const welcomePlayBtn = document.getElementById('welcome-play');
const welcomeDailyBtn = document.getElementById('welcome-daily');
const welcomeSettingsBtn = document.getElementById('welcome-settings');
const welcomeHelpBtn = document.getElementById('welcome-help');

const pauseOverlay = document.getElementById('overlay-pause');
const pauseMeta = document.getElementById('pause-meta');
const pauseResumeBtn = document.getElementById('btn-pause-resume');
const pauseRestartBtn = document.getElementById('btn-pause-restart');
const pauseSettingsBtn = document.getElementById('btn-pause-settings');
const pauseMenuBtn = document.getElementById('btn-pause-menu');

const helpModal = document.getElementById('help-modal');
const closeHelpBtn = document.getElementById('btn-close-help');
let pausedForModal = false;

function isWelcomeVisible() {
  return welcomeOverlay && !welcomeOverlay.classList.contains('hidden');
}

function isPauseVisible() {
  return pauseOverlay && !pauseOverlay.classList.contains('hidden');
}

function renderWelcomeState() {
  const isClassic = !!settings.classic;
  if (isClassic && settings.size !== 4 && settings.size !== 5) {
    settings.size = 4;
  }
  welcomeSigBtn?.setAttribute('aria-pressed', String(!isClassic));
  welcomeClsBtn?.setAttribute('aria-pressed', String(isClassic));
  if (welcomeDesc) {
    const minLen = Math.max(
      activeDifficultyConfig.minWordLength,
      defaultMinWordLength(settings.size)
    );
    const durLabel =
      settings.duration <= 0
        ? 'unlimited'
        : settings.duration % 60 === 0
          ? `${settings.duration / 60} min`
          : `${Math.floor(settings.duration / 60)}:${String(settings.duration % 60).padStart(2, '0')}`;
    welcomeDesc.textContent = isClassic
      ? `Flat 2D Boggle tray · ${minLen}+ letters · ${durLabel}`
      : `3D floating cube · ${settings.adjacency} · ${minLen}+ letters · ${durLabel}`;
  }
  if (welcomeSizes) {
    welcomeSizes.innerHTML = '';
    const sizes = isClassic ? [4, 5] : [3, 4, 5, 6];
    for (const s of sizes) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'seg-btn';
      btn.textContent = isClassic ? `${s}×${s}` : `${s}³`;
      btn.setAttribute('aria-pressed', String(settings.size === s));
      btn.addEventListener('click', () => {
        settings.size = s;
        saveSettings(settings);
        syncUrl('');
        renderWelcomeState();
      });
      welcomeSizes.appendChild(btn);
    }
  }
  if (welcomeBest) {
    const best = getBestScore(isClassic, settings.size);
    const label = isClassic
      ? `Classic ${settings.size}×${settings.size}`
      : `${settings.size}³ Cube`;
    welcomeBest.textContent =
      best > 0 ? `Personal Best (${label}): ★ ${best}` : `${label} · No score yet`;
  }
  if (welcomeDailyBtn) {
    welcomeDailyBtn.textContent = isClassic ? 'Daily 2D' : 'Daily Cube';
  }
}

function showWelcome() {
  hidePause();
  renderWelcomeState();
  welcomeOverlay?.classList.remove('hidden');
  welcomePlayBtn?.focus();
}

function hideWelcome() {
  welcomeOverlay?.classList.add('hidden');
}

function pauseGame() {
  if (mp?.isActive()) return;
  if (game.state !== STATE.PLAYING && game.state !== STATE.COUNTDOWN) return;
  game.pause();
  speech?.stop();
  if (pauseMeta) {
    const modeStr = settings.classic
      ? `Classic ${settings.size}×${settings.size} (2D Boggle)`
      : `${settings.size}³ Cube · ${settings.adjacency}`;
    pauseMeta.textContent = modeStr;
  }
  pauseOverlay?.classList.remove('hidden');
  pauseResumeBtn?.focus();
}

function hidePause() {
  pauseOverlay?.classList.add('hidden');
}

function resumeGame() {
  if (game.state !== STATE.PAUSED) {
    hidePause();
    return;
  }
  hidePause();
  game.unpause();
  if (game.state === STATE.PLAYING) hud.focusInput();
}

function togglePause() {
  if (mp?.isActive()) return;
  if (isWelcomeVisible() || document.querySelector('dialog[open]')) return;
  if (game.state === STATE.PAUSED) resumeGame();
  else if (game.state === STATE.PLAYING || game.state === STATE.COUNTDOWN) pauseGame();
}

function openHelp() {
  if (!helpModal || helpModal.open) return;
  if (!mp?.isActive() && (game.state === STATE.PLAYING || game.state === STATE.COUNTDOWN)) {
    game.pause();
    pausedForModal = true;
  }
  helpModal.showModal();
}

function closeHelp() {
  if (!helpModal?.open) return;
  helpModal.close();
}

function toggleHelp() {
  if (helpModal?.open) closeHelp();
  else openHelp();
}

helpModal?.addEventListener('close', () => {
  if (pausedForModal) {
    pausedForModal = false;
    if (game.state === STATE.PAUSED && !isPauseVisible()) {
      game.unpause();
    }
  }
});

// Close <dialog> on backdrop click
for (const dlg of document.querySelectorAll('dialog.sheet')) {
  dlg.addEventListener('click', (e) => {
    if (e.target === dlg) dlg.close('close');
  });
}

welcomeSigBtn?.addEventListener('click', () => {
  settings.classic = false;
  saveSettings(settings);
  syncUrl('');
  renderWelcomeState();
});

welcomeClsBtn?.addEventListener('click', () => {
  settings.classic = true;
  if (settings.size !== 4 && settings.size !== 5) settings.size = 4;
  settings.adjacency = 'corner';
  saveSettings(settings);
  syncUrl('');
  renderWelcomeState();
});

welcomePlayBtn?.addEventListener('click', () => {
  newRound({ urlSeed: '' });
});

welcomeDailyBtn?.addEventListener('click', () => {
  const seed = dailySeed(new Date(), settings.size, settings.adjacency, !!settings.classic);
  newRound({ seed });
});

welcomeSettingsBtn?.addEventListener('click', () => lobby());
welcomeHelpBtn?.addEventListener('click', () => openHelp());

pauseResumeBtn?.addEventListener('click', () => resumeGame());
pauseRestartBtn?.addEventListener('click', () => {
  hidePause();
  newRound({ urlSeed: '' });
});
pauseSettingsBtn?.addEventListener('click', () => {
  hidePause();
  lobby();
});
pauseMenuBtn?.addEventListener('click', () => {
  hidePause();
  game.reset();
  showWelcome();
});
closeHelpBtn?.addEventListener('click', () => closeHelp());

document.addEventListener('visibilitychange', () => {
  if (mp?.isActive()) return;
  if (document.hidden && (game.state === STATE.PLAYING || game.state === STATE.COUNTDOWN)) {
    pauseGame();
  }
});

// ------------------------------------------------------------ global keys

function isEditableElement(el) {
  if (!el) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
}

window.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;

  const active = document.activeElement;
  const typing = active === hud.input;
  const inField = isEditableElement(active);
  const openDialog = document.querySelector('dialog[open]');

  if (e.key === 'Escape') {
    if (helpModal?.open) {
      e.preventDefault();
      closeHelp();
      return;
    }
    if (openDialog) return; // let native <dialog> cancel/close
    if (isWelcomeVisible()) return;
    if (isPauseVisible()) {
      e.preventDefault();
      resumeGame();
      return;
    }
    const hadInput = (selection && selection.path.length > 0) || hud.inputValue().length > 0;
    if (hadInput || typing) {
      e.preventDefault();
      selection?.clear();
      hud.setInput('');
      hud.setInputStatus(null);
      view.setPath([], null);
      hud.setChips([]);
      hud.input.blur();
      return;
    }
    if (game.state === STATE.PLAYING || game.state === STATE.COUNTDOWN) {
      e.preventDefault();
      pauseGame();
    }
    return;
  }

  if ((e.key === '?' || e.key === 'F1') && !inField) {
    e.preventDefault();
    toggleHelp();
    return;
  }

  if (openDialog) return;

  if (isWelcomeVisible()) {
    if ((e.key === 'Enter' || e.key === ' ') && active === document.body) {
      e.preventDefault();
      newRound({ urlSeed: '' });
    }
    return;
  }

  if (isPauseVisible()) {
    if (e.key === 'p' || e.key === 'P') {
      e.preventDefault();
      resumeGame();
    }
    return;
  }

  if (e.key === 'Enter') {
    if (typing || inField) return; // the field's own keydown handler submits
    e.preventDefault();
    submitTyped();
    return;
  }
  if (inField && !typing) return;
  if (typing && /^[a-zA-Z]$/.test(e.key)) return; // let the field have letters

  switch (e.key) {
    case 'p':
    case 'P':
      if (!typing) {
        togglePause();
        break;
      }
      return;
    case 'x':
    case 'X':
      if (settings.classic) return;
      {
        const v = view.effects.peelTarget > 0 ? 0 : 0.45;
        view.effects.setPeel(v);
        hud.setPeel(v);
      }
      break;
    case '1':
      if (settings.classic) return;
      view.controls.snap('front');
      break;
    case '2':
      if (settings.classic) return;
      view.controls.snap('top');
      break;
    case '3':
      if (settings.classic) return;
      view.controls.snap('iso');
      break;
    case 't':
    case 'T':
      if (!typing) {
        cycleTheme();
        break;
      }
      return;
    case 'h':
    case 'H':
      if (!typing) {
        giveHint();
        break;
      }
      return;
    case 'm':
    case 'M':
      if (!typing) lobby();
      break;
    default:
      return;
  }
  e.preventDefault();
});

window.addEventListener('keydown', (e) => {
  if (e.defaultPrevented) return;
  if (document.querySelector('dialog[open]') || isWelcomeVisible() || isPauseVisible()) return;
  // typing anywhere focuses the field (§4.2)
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (!/^[a-zA-Z]$/.test(e.key)) return;
  if (isEditableElement(document.activeElement)) return;
  if (keyboardPlay?.active) return;
  hud.focusInput();
});

// ------------------------------------------------------------------- lobby

async function lobby() {
  if (mp?.isActive()) return;
  const wasPlaying = game.state === STATE.PLAYING || game.state === STATE.COUNTDOWN;
  if (wasPlaying) game.pause();
  settings.theme = themeSync.getChoice();
  settings.difficulty = difficultySync.get();
  const choice = await openLobby(settings, {
    onThemePreview: (themeId) => themeSync.select(themeId),
    onDifficultyPreview: (diffId) => difficultySync.set(diffId),
    difficultySync,
  });
  if (!choice) {
    if (wasPlaying && game.state === STATE.PAUSED && !isPauseVisible()) game.unpause();
    return;
  }
  if (choice.settings) {
    if (choice.settings.theme && choice.settings.theme !== themeSync.getChoice()) {
      themeSync.select(choice.settings.theme);
    }
    if (choice.settings.difficulty && choice.settings.difficulty !== difficultySync.get()) {
      difficultySync.set(choice.settings.difficulty);
    }
    const { theme: _ignoredTheme, difficulty: _ignoredDifficulty, ...rest } = choice.settings;
    Object.assign(settings, rest);
    saveSettings(rest);
  }
  if (choice.action === 'daily') {
    const seed = dailySeed(new Date(), settings.size, settings.adjacency, !!settings.classic);
    await newRound({ seed });
  } else if (choice.action === 'play') {
    const parsed = choice.seedString ? parseSeed(choice.seedString) : null;
    if (parsed) {
      settings.classic = !!parsed.classic;
      settings.size = parsed.size;
      settings.adjacency = parsed.adjacency;
      saveSettings({ ...settings });
      await newRound({ ...parsed, urlSeed: encodeSeed(parsed) });
    } else {
      await newRound({ urlSeed: '' });
    }
  } else {
    game.duration = settings.duration;
    syncUrl(activeUrlSeed);
    if (isWelcomeVisible()) renderWelcomeState();
    else if (wasPlaying && game.state === STATE.PAUSED && !isPauseVisible()) game.unpause();
  }
}

urlSettings.onNavigate((rawUrl) => {
  if (mp?.isActive()) return;
  if (rawUrl.difficulty && rawUrl.difficulty !== difficultySync.get()) {
    difficultySync.set(rawUrl.difficulty);
  }
  const fromUrl = resolveUrlState(rawUrl);
  settings.classic = fromUrl.classic;
  settings.size = fromUrl.size;
  settings.adjacency = fromUrl.adjacency;
  settings.duration = fromUrl.duration;
  activeUrlSeed = fromUrl.urlSeed;
  if (isWelcomeVisible()) {
    renderWelcomeState();
  } else {
    newRound({ seed: fromUrl.seed, urlSeed: fromUrl.urlSeed, syncUrl: false });
  }
});

// ------------------------------------------------------------------- boot

hud.setState(STATE.LOBBY);
mp = initMultiplayer({
  game,
  hud,
  settings,
  getBoard: () => board,
  startSeededRound: (opts) => newRound(opts),
  hideModals: () => {
    hideWelcome();
    hidePause();
  },
  onLeaveToSolo: () => {
    showWelcome();
  },
});

if (hasRoomParam()) {
  hideWelcome();
  hud.setLoading(true, 'Joining room…');
} else if (shouldAutostart()) {
  newRound({ seed: bootSeed, urlSeed: activeUrlSeed });
} else {
  // Show a live board backdrop behind the Welcome overlay without starting the round timer
  showWelcome();
  requestBoard({
    size: settings.size,
    adjacency: settings.classic ? 'corner' : settings.adjacency,
    classic: !!settings.classic,
    depth: settings.classic ? 1 : settings.size,
    minWordLength: Math.max(
      activeDifficultyConfig.minWordLength,
      defaultMinWordLength(settings.size)
    ),
    vowelRange: activeDifficultyConfig.vowelRange,
  })
    .then((data) => {
      if (!isWelcomeVisible() || mp?.isActive()) return;
      const depth = data.depth ?? (data.classic ? 1 : data.size);
      const grid = new Grid(data.size, data.letters, data.adjacency, depth);
      view.setBoard(grid);
      hud.setBoard({ ...data, depth, classic: !!data.classic || depth === 1 });
      view.frame();
    })
    .catch(() => {});
}
isBooted = true;

// Expose a tiny handle for debugging / the console.
Object.assign(globalThis, {
  troggle: {
    get board() {
      return board;
    },
    game,
    view,
    hud,
    mp,
    difficultySync,
    getDifficultyConfig,
    get seed() {
      return board && encodeSeed(board);
    },
    newRound,
  },
});

// Standardized read-only playtest observation adapter (visible 3D letter cube only; no hidden word list)
window.__cognotikPlaytest = Object.freeze({
  version: 1,
  gameId: 'troggle',
  getConfig() {
    const diffId = activeDifficultyConfig?.id || difficultySync.get();
    const params = new URLSearchParams();
    if (diffId && diffId !== DEFAULT_DIFFICULTY) params.set('difficulty', diffId);
    if (settings.classic) params.set('classic', '1');
    if (activeUrlSeed) params.set('seed', activeUrlSeed);
    const qs = params.toString();
    return {
      difficultyId: diffId,
      levelOrMode: settings.classic ? 'classic-2d' : `cube-${settings.size}x${settings.size}`,
      seed: activeUrlSeed || undefined,
      params: {
        size: settings.size,
        adjacency: settings.classic ? 'corner' : settings.adjacency,
        duration: settings.duration,
        minWordLength: game.minWordLength,
        maxHints: Number.isFinite(activeDifficultyConfig.maxHints)
          ? activeDifficultyConfig.maxHints
          : -1,
      },
      shareUrl: qs ? `../../index.html?${qs}` : '../../index.html',
    };
  },
  getPhase() {
    if (game.state === STATE.RESULTS) return 'won';
    if (game.state === STATE.PAUSED) return 'paused';
    if (game.state === STATE.PLAYING) return 'playing';
    return 'title';
  },
  getMetrics() {
    const elapsedMs =
      game.state === STATE.PLAYING && game._playStart > 0
        ? Math.max(0, Date.now() - game._playStart)
        : 0;
    const foundCount = game.found ? game.found.size : 0;
    return {
      score: game.score ?? 0,
      elapsedMs,
      moves: foundCount,
      progress: Math.min(1, foundCount / 15),
      mistakes: game.misses ?? 0,
      custom: {
        foundWords: foundCount,
        minWordLength: game.minWordLength,
        size: board?.grid?.size ?? settings.size,
        adjacency: board?.grid?.adjacency ?? settings.adjacency,
      },
    };
  },
  getVisibleState() {
    const g = board?.grid;
    if (!g) {
      return { ready: false, letters: [], foundWords: [] };
    }
    return {
      ready: game.state === STATE.PLAYING,
      size: g.size,
      depth: g.depth,
      adjacency: g.adjacency,
      minWordLength: game.minWordLength,
      letters: Array.from(g.letters),
      foundWords: game.found ? Array.from(game.found.keys()) : [],
    };
  },
});

// ---- WebXR (Lazy-loaded via CognotikXR) ----------------------------------
let xrSession = null;

async function enterTroggleXR(ctx = {}) {
  const { CognotikXR } = await import('cognotik-xr');
  if (isWelcomeVisible()) {
    hideWelcome();
    await newRound({ seed: bootSeed, urlSeed: activeUrlSeed });
  }
  const preferredSet = () => {
    if (!selection || !selection.path.length) return null;
    const p = selection.path;
    const set = selection.legal();
    set.add(p[0]);
    set.add(p[p.length - 1]);
    if (p.length > 1) set.add(p[p.length - 2]);
    return set;
  };
  view.xrActive = true;
  xrSession = await CognotikXR.start({
    renderer: view.renderer,
    scene: view.scene,
    camera: view.camera,
    contentRoot: view.block,
    tabletopSizeMeters: 0.56,
    tabletopHeightMeters: 1.05,
    tabletopDistanceMeters: -0.72,
    simulator: Boolean(ctx.simulator),
    onSelect: (raycaster) => {
      if (!selection) return;
      const idx = view.hitTestRay(raycaster, preferredSet());
      if (idx === null) selection.clear();
      else selection.tap(idx);
    },
    hud: {
      controls: [
        { id: 'submit', label: 'Submit', onClick: () => selection && selection.submit?.() },
        { id: 'clear', label: 'Clear', onClick: () => selection && selection.clear() },
        { id: 'new', label: 'New Cube', onClick: () => newRound({}) },
      ],
    },
    onSessionEnd: () => {
      view.xrActive = false;
      view.xrUpdater = null;
      xrSession = null;
    },
  });
  view.xrUpdater = (dt) => {
    if (xrSession) xrSession.update(dt);
  };
  return xrSession;
}

if (window.CognotikGameBar && typeof window.CognotikGameBar.registerXR === 'function') {
  window.CognotikGameBar.registerXR({
    enter: enterTroggleXR,
    exit: () => xrSession && xrSession.end(),
  });
}
document.addEventListener('cognotik:xrrequest', (ev) => {
  enterTroggleXR((ev && ev.detail) || {}).catch((err) => console.warn('[troggle XR]', err));
});
