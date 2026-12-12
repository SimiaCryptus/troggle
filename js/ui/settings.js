/** settings.js — persistence (§9) and the lobby sheet. */

import { getDifficultyConfig } from '../difficultyConfig.js';
import { DEFAULT_DIFFICULTY } from '../difficultySync.js';

const SETTINGS_KEY = 'troggle.settings';
const STATS_KEY = 'troggle.stats';

export const DEFAULTS = Object.freeze({
  classic: false,
  size: 4,
  adjacency: 'corner',
  duration: 180,
  minWordLength: null,
  speechLang: 'en-US',
  reducedMotion: false,
  colorblind: false,
  sound: false,
  theme: 'auto',
});

export function loadSettings() {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    return { ...DEFAULTS, ...(raw ? JSON.parse(raw) : null) };
  } catch {
    return { ...DEFAULTS };
  }
}

export function saveSettings(settings) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    /* private mode */
  }
}

export function loadStats() {
  try {
    return JSON.parse(localStorage.getItem(STATS_KEY) ?? '{}');
  } catch {
    return {};
  }
}

export function statsKey(classic, size) {
  return classic ? `classic:s${size}` : `s${size}`;
}

export function getBestScore(classic, size) {
  const stats = loadStats();
  return stats[statsKey(classic, size)]?.best ?? 0;
}

export function recordRound(results) {
  try {
    const stats = loadStats();
    const key = statsKey(!!results.classic, results.size);
    const prev = stats[key] ?? { best: 0, rounds: 0, words: 0 };
    stats[key] = {
      best: Math.max(prev.best, results.score),
      rounds: prev.rounds + 1,
      words: prev.words + results.found.length,
    };
    stats.history = [
      {
        at: Date.now(),
        classic: !!results.classic,
        seed: results.seedString,
        score: results.score,
      },
      ...(stats.history ?? []),
    ].slice(0, 30);
    localStorage.setItem(STATS_KEY, JSON.stringify(stats));
  } catch {
    /* ignore */
  }
}

function populateSizeOptions(selectEl, isClassic, currentSize) {
  selectEl.innerHTML = '';
  const opts = isClassic
    ? [
        { value: '4', label: '4×4 — Classic Boggle (16 tiles)' },
        { value: '5', label: '5×5 — Big Boggle (25 tiles)' },
      ]
    : [
        { value: '3', label: '3³ — 27 cubes' },
        { value: '4', label: '4³ — 64 cubes' },
        { value: '5', label: '5³ — 125 cubes' },
        { value: '6', label: '6³ — 216 cubes' },
      ];
  for (const o of opts) {
    const el = document.createElement('option');
    el.value = o.value;
    el.textContent = o.label;
    selectEl.appendChild(el);
  }
  const clamped = isClassic ? (currentSize === 5 ? 5 : 4) : currentSize;
  selectEl.value = String(clamped);
}

/**
 * Show the lobby; resolves with `{action, settings, seedString}` or null.
 */
export function openLobby(settings, { onThemePreview, onDifficultyPreview, difficultySync } = {}) {
  const dlg = document.getElementById('lobby');
  const difficultyEl = document.getElementById('set-difficulty');
  const classicEl = document.getElementById('set-classic');
  const size = document.getElementById('set-size');
  const adjacency = document.getElementById('set-adjacency');
  const adjacencyField = document.getElementById('adjacency-field');
  const duration = document.getElementById('set-duration');
  const theme = document.getElementById('set-theme');
  const reduced = document.getElementById('set-reduced');
  const seed = document.getElementById('seed-input');
  const resetBtn = document.getElementById('btn-reset-defaults');

  if (difficultyEl && difficultySync) {
    difficultySync.populateSelect(difficultyEl);
    difficultyEl.value = settings.difficulty || difficultySync.get();
  }

  const syncClassicFields = () => {
    const isClassic = !!classicEl?.checked;
    const prevSize = Number(size.value) || settings.size;
    populateSizeOptions(size, isClassic, prevSize);
    if (adjacencyField) adjacencyField.hidden = isClassic;
    if (adjacency) adjacency.disabled = isClassic;
    if (seed) {
      seed.placeholder = isClassic ? 'troggle:classic:4:8f31c2ab' : 'troggle:4:corner:8f31c2ab';
    }
  };

  if (classicEl) classicEl.checked = !!settings.classic;
  populateSizeOptions(size, !!settings.classic, settings.size);
  adjacency.value = settings.adjacency;
  if (adjacencyField) adjacencyField.hidden = !!settings.classic;
  adjacency.disabled = !!settings.classic;
  duration.value = String(settings.duration);
  if (theme) theme.value = settings.theme || 'auto';
  reduced.checked = !!settings.reducedMotion;
  seed.value = '';
  seed.placeholder = settings.classic ? 'troggle:classic:4:8f31c2ab' : 'troggle:4:corner:8f31c2ab';

  const onThemeChange = () => {
    if (theme && onThemePreview) onThemePreview(theme.value);
  };
  const onDifficultyChange = () => {
    if (!difficultyEl) return;
    const cfg = getDifficultyConfig(difficultyEl.value);
    const isClassic = !!classicEl?.checked;
    populateSizeOptions(size, isClassic, isClassic ? cfg.classicSize : cfg.size);
    if (!isClassic && adjacency) adjacency.value = cfg.adjacency;
    if (duration) duration.value = String(cfg.duration);
    if (onDifficultyPreview) onDifficultyPreview(cfg.id);
  };
  const onClassicChange = () => syncClassicFields();
  const onResetDefaults = () => {
    if (difficultyEl) {
      difficultyEl.value = DEFAULT_DIFFICULTY;
      if (onDifficultyPreview) onDifficultyPreview(DEFAULT_DIFFICULTY);
    }
    if (classicEl) classicEl.checked = DEFAULTS.classic;
    populateSizeOptions(size, DEFAULTS.classic, DEFAULTS.size);
    adjacency.value = DEFAULTS.adjacency;
    if (adjacencyField) adjacencyField.hidden = DEFAULTS.classic;
    adjacency.disabled = DEFAULTS.classic;
    duration.value = String(DEFAULTS.duration);
    reduced.checked = DEFAULTS.reducedMotion;
    seed.value = '';
  };

  theme?.addEventListener('change', onThemeChange);
  difficultyEl?.addEventListener('change', onDifficultyChange);
  classicEl?.addEventListener('change', onClassicChange);
  resetBtn?.addEventListener('click', onResetDefaults);

  return new Promise((resolve) => {
    const onClose = () => {
      theme?.removeEventListener('change', onThemeChange);
      difficultyEl?.removeEventListener('change', onDifficultyChange);
      classicEl?.removeEventListener('change', onClassicChange);
      resetBtn?.removeEventListener('click', onResetDefaults);
      dlg.removeEventListener('close', onClose);
      const action = dlg.returnValue;
      const isClassic = !!classicEl?.checked;
      const nextSize = isClassic ? (Number(size.value) === 5 ? 5 : 4) : Number(size.value);
      const next = {
        difficulty: difficultyEl ? difficultyEl.value : settings.difficulty || DEFAULT_DIFFICULTY,
        classic: isClassic,
        size: nextSize,
        adjacency: isClassic ? 'corner' : adjacency.value,
        duration: Number(duration.value),
        theme: theme ? theme.value : settings.theme,
        reducedMotion: reduced.checked,
      };
      resolve({ action, settings: next, seedString: seed.value.trim() || null });
    };
    dlg.addEventListener('close', onClose);
    if (!dlg.open) dlg.showModal();
  });
}

export default loadSettings;
