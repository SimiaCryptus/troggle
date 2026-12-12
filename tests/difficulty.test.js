import test from 'node:test';
import assert from 'node:assert/strict';
import { DIFFICULTY_LEVELS } from '../js/difficultySync.js';
import { getDifficultyConfig } from '../js/difficultyConfig.js';
import { generateBoard, VOWEL_RANGE } from '../js/core/board.js';

const ADJ_RANK = { corner: 3, edge: 2, face: 1 };
const HIGHLIGHT_RANK = { full: 2, 'path-only': 1, none: 0 };

test('all 11 difficulty levels produce valid, complete configs', () => {
  assert.equal(DIFFICULTY_LEVELS.length, 11);
  for (const lvl of DIFFICULTY_LEVELS) {
    const cfg = getDifficultyConfig(lvl.id);
    assert.equal(cfg.id, lvl.id);
    assert.equal(cfg.rank, lvl.rank);
    assert.ok(Number.isInteger(cfg.size) && cfg.size >= 3 && cfg.size <= 6);
    assert.ok(cfg.classicSize === 4 || cfg.classicSize === 5);
    assert.ok(cfg.adjacency in ADJ_RANK);
    assert.ok(Number.isFinite(cfg.duration) && cfg.duration > 0);
    assert.ok(Number.isInteger(cfg.minWordLength) && cfg.minWordLength >= 3);
    assert.ok(cfg.maxHints === Infinity || (Number.isInteger(cfg.maxHints) && cfg.maxHints >= 0));
    assert.ok(Number.isFinite(cfg.hintDurationMs) && cfg.hintDurationMs >= 0);
    assert.equal(typeof cfg.hintPreferShort, 'boolean');
    assert.ok(cfg.liveWordHighlight in HIGHLIGHT_RANK);
    assert.ok(Array.isArray(cfg.vowelRange) && cfg.vowelRange.length === 2);
    assert.ok(
      Number.isFinite(cfg.vowelRange[0]) &&
        Number.isFinite(cfg.vowelRange[1]) &&
        cfg.vowelRange[0] < cfg.vowelRange[1]
    );
  }
});

test('grade-10 preserves Troggle exact Normal baseline', () => {
  const normal = getDifficultyConfig('grade-10');
  assert.equal(normal.size, 4);
  assert.equal(normal.classicSize, 4);
  assert.equal(normal.adjacency, 'corner');
  assert.equal(normal.duration, 180);
  assert.equal(normal.minWordLength, 3);
  assert.equal(normal.maxHints, Infinity);
  assert.equal(normal.hintDurationMs, 4000);
  assert.equal(normal.hintPreferShort, true);
  assert.equal(normal.liveWordHighlight, 'full');
  assert.deepEqual(normal.vowelRange, [...VOWEL_RANGE]);
});

test('all difficulty parameters progress monotonically from grade-3 to insane', () => {
  const configs = DIFFICULTY_LEVELS.map((l) => getDifficultyConfig(l.id));
  for (let i = 1; i < configs.length; i++) {
    const prev = configs[i - 1];
    const curr = configs[i];
    assert.ok(curr.size >= prev.size, `size regressed at ${curr.id}`);
    assert.ok(curr.classicSize >= prev.classicSize, `classicSize regressed at ${curr.id}`);
    assert.ok(
      ADJ_RANK[curr.adjacency] <= ADJ_RANK[prev.adjacency],
      `adjacency regressed at ${curr.id}`
    );
    assert.ok(curr.duration < prev.duration, `duration not strictly decreasing at ${curr.id}`);
    assert.ok(curr.minWordLength >= prev.minWordLength, `minWordLength regressed at ${curr.id}`);
    assert.ok(curr.maxHints <= prev.maxHints, `maxHints regressed at ${curr.id}`);
    assert.ok(
      curr.hintDurationMs < prev.hintDurationMs,
      `hintDurationMs not strictly decreasing at ${curr.id}`
    );
    assert.ok(
      HIGHLIGHT_RANK[curr.liveWordHighlight] <= HIGHLIGHT_RANK[prev.liveWordHighlight],
      `liveWordHighlight regressed at ${curr.id}`
    );
    assert.ok(curr.vowelRange[0] <= prev.vowelRange[0], `vowelRange[0] regressed at ${curr.id}`);
    assert.ok(curr.vowelRange[1] <= prev.vowelRange[1], `vowelRange[1] regressed at ${curr.id}`);
  }
});

test('generateBoard succeeds cleanly for every difficulty tier', () => {
  for (const lvl of DIFFICULTY_LEVELS) {
    const cfg = getDifficultyConfig(lvl.id);
    const board = generateBoard({
      size: cfg.size,
      adjacency: cfg.adjacency,
      minWordLength: cfg.minWordLength,
      vowelRange: cfg.vowelRange,
      seed: 0x12345678 + lvl.rank,
    });
    assert.equal(board.size, cfg.size);
    assert.equal(board.adjacency, cfg.adjacency);
    assert.equal(board.minWordLength, cfg.minWordLength);
    assert.equal(board.letters.length, cfg.size ** 3);
  }
});
