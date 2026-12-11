/**
 * Game — the single source of truth. See idea.md §2.4 and §8.
 *
 *   LOBBY → COUNTDOWN → PLAYING → RESULTS
 *
 * Emits (as EventTarget events with a `.detail` payload):
 *   'state'  { from, to }
 *   'tick'   { state, remaining, elapsed }
 *   'word'   SubmitResult  (a scored word)
 *   'miss'   SubmitResult  (rejected submission)
 *   'end'    Results
 *
 * Never touches the DOM or three.js. All input paths call submitWord().
 */

import { findAllPaths } from './solver.js';
import { bestScore, totalScore } from './scoring.js';

export const STATE = Object.freeze({
  LOBBY: 'lobby',
  COUNTDOWN: 'countdown',
  PLAYING: 'playing',
  PAUSED: 'paused',
  RESULTS: 'results',
});

export const REASON = Object.freeze({
  OK: 'ok',
  NOT_PLAYING: 'not-playing',
  EMPTY: 'empty',
  TOO_SHORT: 'too-short',
  ALREADY_FOUND: 'already-found',
  CLAIMED_BY_OTHER: 'claimed-by-other',
  NOT_A_WORD: 'not-a-word',
  NO_PATH: 'no-path',
  BAD_PATH: 'bad-path',
});

/** Lowercase, accent-fold, strip everything that is not a–z (§2.1 / §4.3). */
export function normaliseWord(raw) {
  return String(raw ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z]/g, '');
}

export class Game extends EventTarget {
  /**
   * @param {object} [opts]
   * @param {number} [opts.duration=180]     seconds of play
   * @param {number} [opts.countdown=3]      seconds before input unlocks
   * @param {number} [opts.minWordLength]    overrides board.minWordLength
   * @param {() => number} [opts.now]        clock in ms (injectable for tests)
   * @param {boolean} [opts.autoTick=true]   drive tick() from setInterval
   * @param {number} [opts.tickInterval=100] ms
   */
  constructor(opts = {}) {
    super();
    this.duration = opts.duration ?? 180;
    this.countdown = opts.countdown ?? 3;
    this._minWordLength = opts.minWordLength ?? null;
    this.now = opts.now ?? (() => Date.now());
    this.autoTick = opts.autoTick ?? true;
    this.tickInterval = opts.tickInterval ?? 100;

    this.state = STATE.LOBBY;
    this.board = null;
    /** @type {Map<string, {word:string, score:object, path:number[], at:number}>} */
    this.found = new Map();
    /** @type {Map<string, object>} Words claimed by other players in Communal Blitz */
    this.blockedWords = new Map();
    /** @type {string|null} Active multiplayer mode ('classic-boggle' | 'communal-blitz' | null) */
    this.mpMode = null;
    /** @type {((info: {word:string, score:object, path:number[]}) => boolean)|null} */
    this.onBeforeCommit = null;
    this.misses = 0;
    this.results = null;

    this._timer = null;
    this._phaseStart = 0;
    this._playStart = 0;
    this._endedAt = 0;
    this._pausedAt = 0;
    this._pausedFrom = null;
  }

  // ------------------------------------------------------------ accessors

  get minWordLength() {
    return this._minWordLength ?? this.board?.minWordLength ?? 3;
  }

  get grid() {
    return this.board?.grid ?? null;
  }

  get score() {
    return totalScore(this.found);
  }

  /** Seconds left in the current phase (countdown or play). */
  remaining(now = this.now()) {
    const t = this.state === STATE.PAUSED ? this._pausedAt : now;
    const effectiveState = this.state === STATE.PAUSED ? this._pausedFrom : this.state;
    if (effectiveState === STATE.COUNTDOWN) {
      return Math.max(0, this.countdown - (t - this._phaseStart) / 1000);
    }
    if (effectiveState === STATE.PLAYING) {
      if (this.duration <= 0) return Infinity;
      return Math.max(0, this.duration - (t - this._playStart) / 1000);
    }
    return 0;
  }

  /** Seconds of play elapsed. */
  elapsed(now = this.now()) {
    if (this.state === STATE.PLAYING) return (now - this._playStart) / 1000;
    if (this.state === STATE.PAUSED && this._pausedFrom === STATE.PLAYING) {
      return (this._pausedAt - this._playStart) / 1000;
    }
    if (this.state === STATE.RESULTS) return (this._endedAt - this._playStart) / 1000;
    return 0;
  }

  // ---------------------------------------------------------------- flow

  /**
   * Begin a round on `board` (from board.js generateBoard()).
   */
  start(board) {
    if (!board || !board.grid) throw new Error('start() needs a board with a grid');
    this._stopTimer();
    this.board = board;
    this.found = new Map();
    this.blockedWords = new Map();
    this.misses = 0;
    this.results = null;

    const now = this.now();
    this._phaseStart = now;
    if (this.countdown > 0) {
      this._setState(STATE.COUNTDOWN);
    } else {
      this._playStart = now;
      this._setState(STATE.PLAYING);
    }

    if (this.autoTick && typeof setInterval === 'function') {
      this._timer = setInterval(() => this.tick(), this.tickInterval);
    }
    this.tick(now);
  }

  /**
   * Begin a synchronized multiplayer round anchored to `phaseStartMs`.
   * Handles mid-countdown, mid-round, and already-expired reconnects cleanly.
   */
  startAt(board, { phaseStartMs, countdown, duration } = {}) {
    if (!board || !board.grid) throw new Error('startAt() needs a board with a grid');
    this._stopTimer();
    this.board = board;
    this.found = new Map();
    this.blockedWords = new Map();
    this.misses = 0;
    this.results = null;

    if (typeof countdown === 'number') this.countdown = Math.max(0, countdown);
    if (typeof duration === 'number') this.duration = Math.max(0, duration);

    const now = this.now();
    this._phaseStart = typeof phaseStartMs === 'number' ? phaseStartMs : now;
    this._playStart = this._phaseStart + this.countdown * 1000;

    if (this.duration > 0 && now >= this._playStart + this.duration * 1000) {
      this._setState(STATE.PLAYING);
      this.end(this._playStart + this.duration * 1000);
      return;
    }

    if (this.countdown > 0 && now < this._playStart) {
      this._setState(STATE.COUNTDOWN);
    } else {
      this._setState(STATE.PLAYING);
    }

    if (this.autoTick && typeof setInterval === 'function') {
      this._timer = setInterval(() => this.tick(), this.tickInterval);
    }
    this.tick(now);
  }

  /** Advance the clock. Safe to call from any driver (interval, rAF, tests). */
  tick(now = this.now()) {
    if (this.state === STATE.COUNTDOWN) {
      const elapsed = (now - this._phaseStart) / 1000;
      if (elapsed >= this.countdown) {
        this._playStart = this._phaseStart + this.countdown * 1000;
        this._setState(STATE.PLAYING);
      } else {
        this._emit('tick', { state: this.state, remaining: this.countdown - elapsed, elapsed: 0 });
        return;
      }
    }
    if (this.state === STATE.PLAYING) {
      const remaining = this.remaining(now);
      this._emit('tick', { state: this.state, remaining, elapsed: this.elapsed(now) });
      if (this.duration > 0 && remaining <= 0) this.end(this._playStart + this.duration * 1000);
    }
  }

  /** Pause an active round or countdown. */
  pause(now = this.now()) {
    if (this.state !== STATE.PLAYING && this.state !== STATE.COUNTDOWN) return false;
    this._stopTimer();
    this._pausedFrom = this.state;
    this._pausedAt = now;
    this._setState(STATE.PAUSED);
    return true;
  }

  /** Unpause a paused round or countdown. */
  unpause(now = this.now()) {
    if (this.state !== STATE.PAUSED || !this.board) return false;
    const pausedDuration = Math.max(0, now - this._pausedAt);
    if (this._pausedFrom === STATE.COUNTDOWN) {
      this._phaseStart += pausedDuration;
    } else {
      this._playStart += pausedDuration;
    }
    const target = this._pausedFrom || STATE.PLAYING;
    this._pausedFrom = null;
    this._setState(target);
    if (this.autoTick && typeof setInterval === 'function' && !this._timer) {
      this._timer = setInterval(() => this.tick(), this.tickInterval);
    }
    this.tick(now);
    return true;
  }

  /** Finish the round (timer expiry or user action). */
  end(now = this.now()) {
    if (
      this.state !== STATE.PLAYING &&
      this.state !== STATE.COUNTDOWN &&
      this.state !== STATE.PAUSED
    ) {
      return this.results;
    }
    const endTime = this.state === STATE.PAUSED ? this._pausedAt : now;
    this._stopTimer();
    this._endedAt = endTime;
    const timeUp = this.duration > 0 && (endTime - this._playStart) / 1000 >= this.duration;
    this.results = this._buildResults(timeUp);
    this._pausedFrom = null;
    this._setState(STATE.RESULTS);
    this._emit('end', this.results);
    return this.results;
  }
  /** Resume the round after inspecting results or pausing. */
  resume() {
    if (this.state !== STATE.RESULTS || !this.board) return;
    const now = this.now();
    const paused = now - this._endedAt;
    this._playStart += paused;
    // If time was up, switch to unlimited so the player can keep finding words
    if (this.duration > 0 && this.remaining(now) <= 0) {
      this.duration = 0;
    }
    this.results = null;
    this._setState(STATE.PLAYING);
    if (this.autoTick && typeof setInterval === 'function' && !this._timer) {
      this._timer = setInterval(() => this.tick(), this.tickInterval);
    }
    this.tick(now);
  }

  /** Back to the lobby; keeps the board reference for "replay". */
  reset() {
    this._stopTimer();
    this._setState(STATE.LOBBY);
  }

  // -------------------------------------------------------------- submit

  /**
   * The one funnel for every input path (§4).
   *
   * @param {string} rawWord   typed / spoken word; may be '' when `path` is given
   * @param {number[]|null} [path]  cube indices from tap/drag selection
   * @returns {{ok:boolean, reason:string, word:string, score?:object, path?:number[]}}
   */
  submitWord(rawWord, path = null) {
    const grid = this.grid;
    let word = normaliseWord(rawWord);

    if (this.state !== STATE.PLAYING || !grid) {
      return this._reject(REASON.NOT_PLAYING, word, path, false);
    }

    if (path && path.length) {
      if (!grid.isValidPath(path)) return this._reject(REASON.BAD_PATH, word, path);
      const spelled = grid.wordFromPath(path).toLowerCase();
      if (!word) word = spelled;
      else if (word !== spelled) return this._reject(REASON.BAD_PATH, word, path);
    }

    if (!word) return this._reject(REASON.EMPTY, word, path, false);
    if (word.length < this.minWordLength) return this._reject(REASON.TOO_SHORT, word, path);
    if (this.found.has(word)) return this._reject(REASON.ALREADY_FOUND, word, path, false);
    if (this.blockedWords.has(word)) {
      return this._reject(REASON.CLAIMED_BY_OTHER, word, path, false, {
        claimant: this.blockedWords.get(word),
      });
    }

    const hit = this._lookup(word);
    if (!hit.ok) return this._reject(hit.reason, word, path);

    if (typeof this.onBeforeCommit === 'function') {
      const proceed = this.onBeforeCommit({ word, score: hit.score, path: hit.path });
      if (proceed === false) {
        return {
          ok: true,
          pending: true,
          reason: REASON.OK,
          word,
          score: hit.score,
          path: hit.path,
        };
      }
    }

    return this.commitWord(word, { score: hit.score, path: hit.path });
  }

  /**
   * Commit a validated word into `this.found` and emit 'word'.
   * Used directly by submitWord() and by multiplayer Communal Blitz on server echo.
   */
  commitWord(word, { score, path, at, replayed = false } = {}) {
    if (!word || this.found.has(word)) return { ok: false, reason: REASON.ALREADY_FOUND, word };
    let finalScore = score;
    let finalPath = path;
    if (!finalScore || !finalPath) {
      const hit = this.board ? this._lookup(word) : { ok: false };
      if (!hit.ok) return { ok: false, reason: hit.reason || REASON.NOT_A_WORD, word };
      finalScore = finalScore || hit.score;
      finalPath = finalPath || hit.path;
    }
    const entry = { word, score: finalScore, path: finalPath, at: at ?? this.elapsed() };
    this.found.set(word, entry);
    const result = {
      ok: true,
      reason: REASON.OK,
      word,
      score: finalScore,
      path: finalPath,
      replayed,
    };
    this._emit('word', result);
    return result;
  }

  /** Record a word claimed by another player (Communal Blitz). */
  blockWord(word, claimant) {
    if (!word) return;
    this.blockedWords.set(word, claimant);
  }

  /**
   * Dictionary + path check. Prefers the pre-solved word map (authoritative,
   * O(1)); falls back to trie + live path search when only a trie is present.
   * @private
   */
  _lookup(word) {
    const { words, trie, grid } = this.board;
    if (words) {
      const e = words.get(word);
      if (e) return { ok: true, score: e.score, path: e.path };
      // Distinguish "not a word" from "not on this board" when we can.
      if (trie && trie.isWord(word)) return { ok: false, reason: REASON.NO_PATH };
      if (!trie && findAllPaths(grid, word, { limit: 1 }).length) {
        return { ok: false, reason: REASON.NOT_A_WORD };
      }
      return { ok: false, reason: trie ? REASON.NOT_A_WORD : REASON.NO_PATH };
    }
    if (trie) {
      if (!trie.isWord(word)) return { ok: false, reason: REASON.NOT_A_WORD };
      const paths = findAllPaths(grid, word);
      if (!paths.length) return { ok: false, reason: REASON.NO_PATH };
      const best = bestScore(word, paths, grid);
      return { ok: true, score: best.score, path: best.path };
    }
    // No dictionary at all: accept anything findable (dev / M1 fallback).
    const paths = findAllPaths(grid, word);
    if (!paths.length) return { ok: false, reason: REASON.NO_PATH };
    const best = bestScore(word, paths, grid);
    return { ok: true, score: best.score, path: best.path };
  }

  _reject(reason, word, path, countsAsMiss = true, extra = null) {
    const result = { ok: false, reason, word, path: path ?? null, ...(extra || {}) };
    if (countsAsMiss && this.state === STATE.PLAYING) {
      this.misses++;
      this._emit('miss', result);
    } else if (reason === REASON.CLAIMED_BY_OTHER && this.state === STATE.PLAYING) {
      this._emit('miss', result);
    }
    return result;
  }

  // ------------------------------------------------------------- results

  _buildResults(timeUp = false) {
    const found = [...this.found.values()];
    const missed = [];
    if (this.board.words) {
      for (const [word, e] of this.board.words) {
        if (!this.found.has(word)) missed.push({ word, score: e.score, path: e.path });
      }
      missed.sort((a, b) => b.score.total - a.score.total || a.word.localeCompare(b.word));
    }
    const best = found.reduce((a, b) => (!a || b.score.total > a.score.total ? b : a), null);
    const minutes = Math.max(this.elapsed(this._endedAt), 1e-9) / 60;
    return {
      seedString: this.board.seedString ?? null,
      size: this.board.size,
      depth: this.board.depth ?? this.board.size,
      classic: !!this.board.classic,
      adjacency: this.board.adjacency,
      score: this.score,
      found,
      missed,
      misses: this.misses,
      best,
      wordsPerMinute: found.length / minutes,
      duration: this.elapsed(this._endedAt),
      possible: this.board.words ? this.board.words.size : null,
      timeUp,
    };
  }

  // ------------------------------------------------------------ internals

  _setState(to) {
    const from = this.state;
    if (from === to) return;
    this.state = to;
    this._emit('state', { from, to });
  }

  _emit(type, detail) {
    const e = new Event(type);
    e.detail = detail;
    this.dispatchEvent(e);
  }

  _stopTimer() {
    if (this._timer !== null) {
      clearInterval(this._timer);
      this._timer = null;
    }
  }
}

export default Game;
