/**
 * hud.js — every piece of chrome around the canvas (§7).
 * Reads nothing from the game directly; main.js feeds it.
 */

import { STATE } from '../core/game.js';

const $ = (id) => document.getElementById(id);

export class Hud {
  constructor() {
    this.timer = $('timer');
    this.title = $('title');
    this.score = $('score');
    this.chips = $('chips');
    this.input = $('word-input');
    this.foundList = $('found-list');
    this.foundCount = $('found-count');
    this.foundPoints = $('found-points');
    this.found = $('found');
    this.loading = $('overlay-loading');
    this.countdown = $('overlay-countdown');
    this.wordbar = $('wordbar');
    this.announcer = $('announcer');
    this.srBoard = $('sr-board');
    this.peelSlider = $('peel-slider');
    this.peelLabel = $('peel-label');
    this.peelTool = $('peel-tool');
    this.classicBadge = $('classic-badge');
    this.difficultyBadge = $('difficulty-badge');
    this.cubeOnlyBtns = [...document.querySelectorAll('.cube-only')];
    this.pauseBtn = $('btn-pause');
    this.hintBtn = $('btn-hint');
    this.endBtn = $('btn-end');
    this.menuBtn = $('btn-menu');
    this.mpStrip = $('mp-roster-strip');
    this.mic = $('btn-mic');
    this.hintLine = $('hint-line');

    this._points = 0;
    this._count = 0;
  }

  // -------------------------------------------------------------- binding

  bind(on) {
    this.on = on;
    $('btn-submit').addEventListener('click', () => on.onSubmit?.());
    $('btn-clear').addEventListener('click', () => on.onClear?.());
    this.mic.addEventListener('click', () => on.onMic?.());
    $('btn-menu').addEventListener('click', () => on.onMenu?.());
    $('btn-pause')?.addEventListener('click', () => on.onPause?.());
    $('btn-help')?.addEventListener('click', () => on.onHelp?.());
    $('btn-front').addEventListener('click', () => on.onSnap?.('front'));
    $('btn-top').addEventListener('click', () => on.onSnap?.('top'));
    $('btn-iso').addEventListener('click', () => on.onSnap?.('iso'));
    $('btn-hint')?.addEventListener('click', () => on.onHint?.());
    $('btn-end')?.addEventListener('click', () => on.onEnd?.());

    this.peelSlider.addEventListener('input', () => {
      const v = Number(this.peelSlider.value) / 100;
      this.setPeel(v);
      on.onPeel?.(v);
    });

    this.input.addEventListener('input', () => on.onType?.(this.input.value));
    this.input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        on.onSubmit?.();
      }
    });

    $('found-summary').addEventListener('click', () => {
      const collapsed = this.found.dataset.collapsed === 'true';
      this.found.dataset.collapsed = String(!collapsed);
      $('found-summary').setAttribute('aria-expanded', String(collapsed));
    });
  }

  // ---------------------------------------------------------------- board

  setBoard(board) {
    const isClassic = !!board.classic || (board.depth ?? board.size) === 1;
    this.title.textContent = isClassic
      ? `${board.size}×${board.size} · 2D`
      : `${board.size}³ · ${board.adjacency}`;
    this.classicBadge?.classList.toggle('hidden', !isClassic);
    this.peelTool?.classList.toggle('hidden', isClassic);
    for (const btn of this.cubeOnlyBtns) btn.classList.toggle('hidden', isClassic);
    this.setPeel(0);
    this.hintLine.textContent = isClassic
      ? `${board.minWordLength}+ letters · tap or drag adjacent letters · 8 neighbors`
      : `${board.minWordLength}+ letters · tap letters to spell · peel to see inside`;
  }

  reset() {
    this._points = 0;
    this._count = 0;
    this.foundList.innerHTML = '';
    this.foundCount.textContent = '0';
    this.foundPoints.textContent = '0';
    this.setScore(0);
    this.setChips([]);
    this.setInput('');
    this.setInputStatus(null);
  }

  setSrMirror(grid) {
    const n = grid.size;
    const d = grid.depth ?? n;
    let html = '';
    for (let z = 0; z < d; z++) {
      html += `<table><caption>${d === 1 ? 'Board' : `Layer ${z + 1}`}</caption><tbody>`;
      for (let y = 0; y < n; y++) {
        html += '<tr>';
        for (let x = 0; x < n; x++) html += `<td>${grid.letterAt(grid.index(x, y, z))}</td>`;
        html += '</tr>';
      }
      html += '</tbody></table>';
    }
    this.srBoard.innerHTML = html;
  }

  // ----------------------------------------------------------------- hud

  setState(state) {
    const playing = state === STATE.PLAYING;
    this.input.disabled = !playing;
    if (this.pauseBtn) {
      this.pauseBtn.textContent = state === STATE.PAUSED ? '▶' : '❚❚';
      this.pauseBtn.setAttribute('aria-label', state === STATE.PAUSED ? 'Resume' : 'Pause');
    }
    if (state === STATE.RESULTS) this.setChips([]);
  }

  setTimer(seconds, elapsed = 0) {
    if (!Number.isFinite(seconds)) {
      const s = Math.floor(elapsed);
      const mm = Math.floor(s / 60);
      const ss = String(s % 60).padStart(2, '0');
      this.timer.textContent = `∞ ${mm}:${ss}`;
      this.timer.classList.remove('low');
      return;
    }
    const s = Math.max(0, Math.ceil(seconds));
    const mm = Math.floor(s / 60);
    const ss = String(s % 60).padStart(2, '0');
    this.timer.textContent = `${mm}:${ss}`;
    this.timer.classList.toggle('low', s <= 15);
  }

  setCountdown(n) {
    if (n == null) {
      this.countdown.classList.add('hidden');
      return;
    }
    this.countdown.classList.remove('hidden');
    this.countdown.firstElementChild.textContent = String(Math.max(1, n));
  }

  setLoading(on, text) {
    this.loading.classList.toggle('hidden', !on);
    if (text) this.loading.querySelector('p').textContent = text;
  }

  setScore(value, bump = false) {
    this.score.textContent = `★ ${value}`;
    this.foundPoints.textContent = String(value);
    if (bump) {
      this.score.classList.remove('bump');
      void this.score.offsetWidth;
      this.score.classList.add('bump');
    }
  }

  setChips(letters) {
    this.chips.innerHTML = '';
    for (const l of letters) {
      const el = document.createElement('span');
      el.className = 'chip';
      el.textContent = l === 'QU' ? 'Qu' : l;
      this.chips.appendChild(el);
    }
  }

  addFound(entry, claimant = null) {
    this._count++;
    this.foundCount.textContent = String(this._count);
    const li = document.createElement('li');
    const btn = document.createElement('button');
    btn.type = 'button';
    if (claimant) {
      if (!claimant.isMe) btn.classList.add('mp-claimed-other');
      const pill = document.createElement('span');
      pill.className = 'mp-claim-pill';
      pill.style.background = claimant.color;
      pill.textContent = claimant.initials;
      pill.title = claimant.name;
      btn.appendChild(pill);
    }
    btn.appendChild(document.createTextNode(entry.word.toUpperCase()));
    const pts = document.createElement('b');
    pts.textContent = String(entry.score.total);
    btn.appendChild(pts);
    btn.title = claimant ? `Claimed by ${claimant.name} — tap to replay path` : 'Replay this path';
    btn.addEventListener('click', () => this.on?.onReplay?.(entry));
    li.appendChild(btn);
    this.foundList.prepend(li);
  }

  // ----------------------------------------------------------- multiplayer

  setMultiplayerControls({ active = false, canEnd = true } = {}) {
    this.pauseBtn?.classList.toggle('hidden', active);
    this.hintBtn?.classList.toggle('hidden', active);
    this.menuBtn?.classList.toggle('hidden', active);
    this.endBtn?.classList.toggle('hidden', active && !canEnd);
  }

  renderMultiplayerRoster(info) {
    if (!this.mpStrip) return;
    if (!info) {
      this.mpStrip.classList.add('hidden');
      this.mpStrip.innerHTML = '';
      return;
    }
    this.mpStrip.classList.remove('hidden');
    this.mpStrip.innerHTML = '';

    const tag = document.createElement('span');
    tag.className = 'mp-strip-tag';
    tag.textContent = info.modeLabel || 'Online';
    this.mpStrip.appendChild(tag);

    const row = document.createElement('div');
    row.className = 'mp-strip-players';

    const list = (info.players || []).slice().sort((a, b) => {
      const sa = info.scores?.get(a.uid)?.score ?? 0;
      const sb = info.scores?.get(b.uid)?.score ?? 0;
      return sb - sa || (a.seat ?? 99) - (b.seat ?? 99);
    });

    for (const p of list) {
      const chip = document.createElement('span');
      chip.className = 'mp-player-chip';
      if (p.uid === info.myUid) chip.classList.add('is-me');
      if (p.connected === false) chip.classList.add('is-off');

      const dot = document.createElement('span');
      dot.className = 'mp-dot';
      dot.style.background = p.color || 'var(--accent)';

      const name = document.createElement('span');
      name.className = 'mp-player-name';
      name.textContent = p.uid === info.myUid ? `${p.name} (you)` : p.name;

      const st = info.scores?.get(p.uid) || { score: 0, count: 0 };
      const scoreEl = document.createElement('span');
      scoreEl.className = 'mp-player-stat';
      scoreEl.textContent = `★${st.score}`;

      const wordsEl = document.createElement('span');
      wordsEl.className = 'mp-player-words';
      wordsEl.textContent = `${st.count}w`;

      chip.append(dot, name, scoreEl, wordsEl);
      row.appendChild(chip);
    }

    this.mpStrip.appendChild(row);
  }

  // ---------------------------------------------------------------- input

  inputValue() {
    return this.input.value;
  }
  setInput(v) {
    this.input.value = v;
  }
  focusInput() {
    if (!this.input.disabled) this.input.focus();
  }
  selectInput() {
    this.input.select?.();
  }

  setInputStatus(cls) {
    this.input.classList.remove('is-word', 'is-path', 'is-none');
    if (cls) this.input.classList.add(cls);
  }

  shake() {
    this.wordbar.classList.remove('shake');
    void this.wordbar.offsetWidth;
    this.wordbar.classList.add('shake');
    setTimeout(() => this.wordbar.classList.remove('shake'), 420);
  }

  announce(message) {
    this.announcer.textContent = message;
  }

  // ------------------------------------------------------------ view tools

  setPeel(v) {
    const pct = Math.round(Math.max(0, Math.min(1, Number(v) || 0)) * 100);
    this.peelLabel.textContent = `peel ${pct}%`;
    this.peelSlider.value = String(pct);
  }

  setMic(state) {
    this.mic.dataset.state = state;
  }

  hideMic() {
    this.mic.hidden = true;
  }

  setDifficulty(info) {
    if (!this.difficultyBadge || !info) return;
    this.difficultyBadge.textContent = info.shortLabel || info.label || 'Normal';
    this.difficultyBadge.title = info.label || 'Grade 10 (Normal)';
    this.difficultyBadge.setAttribute('aria-label', `Difficulty: ${info.label}`);
  }

  setHintBudget({ remaining, max }) {
    if (!this.hintBtn) return;
    if (max === 0) {
      this.hintBtn.textContent = 'hint';
      this.hintBtn.disabled = true;
      this.hintBtn.title = 'Hints disabled at this difficulty';
      return;
    }
    if (!Number.isFinite(max)) {
      this.hintBtn.textContent = 'hint';
      this.hintBtn.disabled = false;
      this.hintBtn.title = 'Get a hint (H)';
      return;
    }
    const left = Math.max(0, remaining);
    this.hintBtn.textContent = `hint (${left})`;
    this.hintBtn.disabled = left <= 0;
    this.hintBtn.title = left > 0 ? `Get a hint (H) — ${left} left` : 'No hints remaining';
  }
}

export default Hud;
