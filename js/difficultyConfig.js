/**
 * Troggle — 11-level difficulty calibration (US Grades 3–10 + Challenge tiers).
 *
 * Anchor: `grade-10` ("Grade 10 (Normal)") preserves Troggle's exact default
 * Normal balance: 4³ cube (4×4 in Classic 2D), corner adjacency (26 neighbors),
 * 180s timer, 3+ letter minimum, unlimited hints (4000ms), full live typing
 * validation, and [0.28, 0.45] vowel ratio gate.
 */

import { describeDifficulty } from './difficultySync.js';

export const DIFFICULTY_TABLE = Object.freeze({
  'grade-3': Object.freeze({
    size: 3,
    classicSize: 4,
    adjacency: 'corner',
    duration: 360,
    minWordLength: 3,
    maxHints: Infinity,
    hintDurationMs: 6500,
    hintPreferShort: true,
    liveWordHighlight: 'full',
    vowelRange: Object.freeze([0.34, 0.48]),
  }),
  'grade-4': Object.freeze({
    size: 3,
    classicSize: 4,
    adjacency: 'corner',
    duration: 330,
    minWordLength: 3,
    maxHints: Infinity,
    hintDurationMs: 6000,
    hintPreferShort: true,
    liveWordHighlight: 'full',
    vowelRange: Object.freeze([0.33, 0.48]),
  }),
  'grade-5': Object.freeze({
    size: 3,
    classicSize: 4,
    adjacency: 'corner',
    duration: 300,
    minWordLength: 3,
    maxHints: Infinity,
    hintDurationMs: 5500,
    hintPreferShort: true,
    liveWordHighlight: 'full',
    vowelRange: Object.freeze([0.32, 0.47]),
  }),
  'grade-6': Object.freeze({
    size: 4,
    classicSize: 4,
    adjacency: 'corner',
    duration: 270,
    minWordLength: 3,
    maxHints: Infinity,
    hintDurationMs: 5000,
    hintPreferShort: true,
    liveWordHighlight: 'full',
    vowelRange: Object.freeze([0.31, 0.47]),
  }),
  'grade-7': Object.freeze({
    size: 4,
    classicSize: 4,
    adjacency: 'corner',
    duration: 240,
    minWordLength: 3,
    maxHints: Infinity,
    hintDurationMs: 4750,
    hintPreferShort: true,
    liveWordHighlight: 'full',
    vowelRange: Object.freeze([0.3, 0.46]),
  }),
  'grade-8': Object.freeze({
    size: 4,
    classicSize: 4,
    adjacency: 'corner',
    duration: 210,
    minWordLength: 3,
    maxHints: Infinity,
    hintDurationMs: 4500,
    hintPreferShort: true,
    liveWordHighlight: 'full',
    vowelRange: Object.freeze([0.29, 0.46]),
  }),
  'grade-9': Object.freeze({
    size: 4,
    classicSize: 4,
    adjacency: 'corner',
    duration: 195,
    minWordLength: 3,
    maxHints: Infinity,
    hintDurationMs: 4250,
    hintPreferShort: true,
    liveWordHighlight: 'full',
    vowelRange: Object.freeze([0.29, 0.45]),
  }),
  'grade-10': Object.freeze({
    size: 4,
    classicSize: 4,
    adjacency: 'corner',
    duration: 180,
    minWordLength: 3,
    maxHints: Infinity,
    hintDurationMs: 4000,
    hintPreferShort: true,
    liveWordHighlight: 'full',
    vowelRange: Object.freeze([0.28, 0.45]),
  }),
  hard: Object.freeze({
    size: 4,
    classicSize: 4,
    adjacency: 'edge',
    duration: 150,
    minWordLength: 4,
    maxHints: 3,
    hintDurationMs: 3000,
    hintPreferShort: false,
    liveWordHighlight: 'path-only',
    vowelRange: Object.freeze([0.25, 0.42]),
  }),
  'very-hard': Object.freeze({
    size: 5,
    classicSize: 5,
    adjacency: 'edge',
    duration: 120,
    minWordLength: 4,
    maxHints: 1,
    hintDurationMs: 2500,
    hintPreferShort: false,
    liveWordHighlight: 'path-only',
    vowelRange: Object.freeze([0.22, 0.39]),
  }),
  insane: Object.freeze({
    size: 5,
    classicSize: 5,
    adjacency: 'face',
    duration: 90,
    minWordLength: 5,
    maxHints: 0,
    hintDurationMs: 0,
    hintPreferShort: false,
    liveWordHighlight: 'none',
    vowelRange: Object.freeze([0.2, 0.36]),
  }),
});

/**
 * Return the full calibrated Troggle config for any canonical difficulty ID,
 * alias, rank (3–13), or level info object.
 */
export function getDifficultyConfig(levelOrId) {
  const info = describeDifficulty(levelOrId);
  const preset = DIFFICULTY_TABLE[info.id] || DIFFICULTY_TABLE['grade-10'];
  return {
    ...info,
    ...preset,
    vowelRange: [...preset.vowelRange],
  };
}

export default getDifficultyConfig;
