/**
 * multiplayer.js — Troggle multiplayer adapter for window.CognotikMultiplayer.
 *
 * Supports:
 *   - classic-boggle : Seeded race with throttled heartbeats & post-round duplicate cancellation
 *   - communal-blitz : First-claim-wins shared board using atomic claimKey
 *
 * Single-player remains 100% offline when no ?room= is active.
 */

import { STATE } from './core/game.js';
import { randomSeed } from './core/rng.js';
import { toast } from './ui/toasts.js';
import { updateMultiplayerStandings } from './ui/results.js';

const PLAYER_COLORS = [
  '#4cc9f0',
  '#f72585',
  '#80ed99',
  '#ffd166',
  '#b5179e',
  '#ff9f1c',
  '#72efdd',
  '#c77dff',
];

const HEARTBEAT_MS = 1500;
const SUBMIT_GRACE_MS = 5000;
const MAX_SUBMIT_WORDS = 350;

function toEpochMs(ts) {
  const n = Number(ts);
  if (!Number.isFinite(n) || n <= 0) return Date.now();
  return n < 1e12 ? n * 1000 : n;
}

function seedTo32(seed) {
  try {
    if (typeof seed === 'bigint') return Number(seed & 0xffffffffn) >>> 0;
    if (typeof seed === 'string' && /^\d+$/.test(seed)) {
      return Number(BigInt(seed) & 0xffffffffn) >>> 0;
    }
    const n = Number(seed);
    if (Number.isFinite(n)) return n >>> 0;
  } catch {
    /* fallback below */
  }
  return randomSeed();
}

function initialsOf(name) {
  const parts = String(name || 'P')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return String(name || 'P')
    .replace(/[^a-zA-Z0-9]/g, '')
    .slice(0, 2)
    .toUpperCase() || 'P';
}

function formatDurationLabel(sec) {
  if (!sec || sec <= 0) return 'Unlimited';
  if (sec % 60 === 0) return `${sec / 60} min`;
  return `${sec}s`;
}

export function initMultiplayer({
  game,
  hud,
  settings,
  getBoard,
  startSeededRound,
  hideModals,
  onLeaveToSolo,
}) {
  const sdk = window.CognotikMultiplayer;

  const lobbyOverlay = document.getElementById('overlay-mp-lobby');
  const lobbyTitle = document.getElementById('mp-lobby-title');
  const lobbyMode = document.getElementById('mp-lobby-mode');
  const lobbyMeta = document.getElementById('mp-lobby-meta');
  const lobbyQr = document.getElementById('mp-lobby-qr');
  const lobbyPlayers = document.getElementById('mp-lobby-players');
  const lobbyStatus = document.getElementById('mp-lobby-status');
  const btnStart = document.getElementById('mp-btn-start');
  const btnCopy = document.getElementById('mp-btn-copy');
  const btnLeave = document.getElementById('mp-btn-leave');

  const state = {
    active: false,
    roomId: null,
    mode: 'classic-boggle',
    hostId: null,
    myUid: null,
    roomSeed: null,
    roomSettings: { classic: false, size: 4, adjacency: 'corner', duration: 180 },
    players: [],
    replaying: false,
    roundId: 0,
    roundActive: false,
    roundFinished: false,
    scores: new Map(), // uid -> { score, count }
    // Communal Blitz state
    claimedWords: new Map(), // word -> { uid, pts, seq }
    pendingClaims: new Set(), // words awaiting server echo
    // Classic Boggle state
    submissions: new Map(), // uid -> { uid, words, rawScore, seq }
    submittedMyRound: false,
    graceTimer: null,
    finalized: false,
    // Heartbeat throttling
    heartbeatTimer: null,
    lastHeartbeatAt: 0,
    lastHeartbeatSent: null,
  };

  let eventQueue = Promise.resolve();

  function modeLabel(mode = state.mode) {
    return mode === 'communal-blitz' ? 'Communal Blitz' : 'Classic Boggle';
  }

  function playerColor(p, fallbackIdx = 0) {
    const idx = typeof p?.seat === 'number' && p.seat >= 0 ? p.seat : fallbackIdx;
    return PLAYER_COLORS[idx % PLAYER_COLORS.length];
  }

  function decoratedPlayers() {
    return state.players.map((p, idx) => ({
      ...p,
      color: playerColor(p, idx),
      initials: initialsOf(p.name),
      isMe: p.uid === state.myUid,
    }));
  }

  function findPlayer(uid) {
    const list = decoratedPlayers();
    return (
      list.find((p) => p.uid === uid) || {
        uid,
        name: 'Player',
        seat: 0,
        connected: false,
        color: PLAYER_COLORS[0],
        initials: 'P',
        isMe: uid === state.myUid,
      }
    );
  }

  function isEffectiveHost() {
    if (!state.active || !state.myUid) return false;
    const connected = state.players.filter((p) => p.connected !== false);
    if (connected.some((p) => p.uid === state.hostId)) {
      return state.myUid === state.hostId;
    }
    const sorted = connected.slice().sort((a, b) => (a.seat ?? 999) - (b.seat ?? 999));
    return sorted.length > 0 && sorted[0].uid === state.myUid;
  }

  function clearTimers() {
    if (state.graceTimer) {
      clearTimeout(state.graceTimer);
      state.graceTimer = null;
    }
    if (state.heartbeatTimer) {
      clearTimeout(state.heartbeatTimer);
      state.heartbeatTimer = null;
    }
  }

  function resetRoundState(nextRoundId) {
    clearTimers();
    state.roundId = nextRoundId;
    state.roundActive = true;
    state.roundFinished = false;
    state.scores = new Map();
    for (const p of state.players) {
      state.scores.set(p.uid, { score: 0, count: 0 });
    }
    state.claimedWords = new Map();
    state.pendingClaims = new Set();
    state.submissions = new Map();
    state.submittedMyRound = false;
    state.finalized = false;
    state.lastHeartbeatAt = 0;
    state.lastHeartbeatSent = null;
  }

  // ----------------------------------------------------------- UI helpers

  function updateRosterStrip() {
    if (!state.active) {
      hud.renderMultiplayerRoster(null);
      return;
    }
    hud.renderMultiplayerRoster({
      modeLabel: modeLabel(),
      players: decoratedPlayers(),
      myUid: state.myUid,
      scores: state.scores,
    });
  }

  function updateControls() {
    if (!state.active) {
      hud.setMultiplayerControls({ active: false, canEnd: true });
      return;
    }
    const canEnd =
      state.mode === 'communal-blitz' &&
      state.roomSettings.duration <= 0 &&
      isEffectiveHost();
    hud.setMultiplayerControls({ active: true, canEnd });
  }

  function showLobbyOverlay() {
    if (!lobbyOverlay || !state.active) return;
    hideModals?.();
    const resDlg = document.getElementById('results');
    if (resDlg?.open) resDlg.close();

    if (lobbyTitle) lobbyTitle.textContent = `Room ${state.roomId || ''}`.trim();
    if (lobbyMode) lobbyMode.textContent = modeLabel();
    if (lobbyMeta) {
      const cfg = state.roomSettings;
      const boardDesc = cfg.classic
        ? `Classic ${cfg.size}×${cfg.size} (2D)`
        : `${cfg.size}³ Cube · ${cfg.adjacency}`;
      lobbyMeta.textContent = `${boardDesc} · ${formatDurationLabel(cfg.duration)}`;
    }
    if (lobbyQr && sdk && typeof sdk.renderQrSvg === 'function') {
      const url = sdk.getShareUrl();
      lobbyQr.innerHTML = sdk.renderQrSvg(url, 148) || '';
    }
    renderLobbyPlayers();
    lobbyOverlay.classList.remove('hidden');
  }

  function hideLobbyOverlay() {
    lobbyOverlay?.classList.add('hidden');
  }

  function renderLobbyPlayers() {
    if (!lobbyPlayers) return;
    const list = decoratedPlayers();
    lobbyPlayers.innerHTML = '';
    for (const p of list) {
      const li = document.createElement('li');
      if (p.connected === false) li.classList.add('is-off');

      const dot = document.createElement('span');
      dot.className = 'mp-dot';
      dot.style.background = p.color;

      const name = document.createElement('span');
      name.textContent = p.isMe ? `${p.name} (you)` : p.name;

      li.append(dot, name);

      const badges = [];
      if (p.uid === state.hostId) badges.push('host');
      if (p.connected === false) badges.push('offline');
      if (badges.length) {
        const b = document.createElement('span');
        b.className = 'mp-lobby-badge';
        b.textContent = badges.join(' · ');
        li.appendChild(b);
      }
      lobbyPlayers.appendChild(li);
    }

    const connectedCount = list.filter((p) => p.connected !== false).length;
    const host = isEffectiveHost();
    if (btnStart) {
      btnStart.style.display = host ? '' : 'none';
      btnStart.disabled = false;
      btnStart.textContent = connectedCount >= 2 ? 'Start Round' : 'Start Round (Solo Preview)';
    }
    if (lobbyStatus) {
      if (host) {
        lobbyStatus.textContent =
          connectedCount >= 2
            ? `${connectedCount} players ready — click Start Round when ready.`
            : 'Waiting for friends to join via link or QR code…';
      } else {
        lobbyStatus.textContent = 'Waiting for host to start the round…';
      }
    }
  }

  // ----------------------------------------------------------- Lobby buttons

  btnStart?.addEventListener('click', () => {
    if (!state.active || !isEffectiveHost()) return;
    startNewMultiplayerRound();
  });

  btnCopy?.addEventListener('click', async () => {
    if (!sdk) return;
    const url = sdk.getShareUrl();
    try {
      await navigator.clipboard.writeText(url);
      btnCopy.textContent = 'Invite Link Copied!';
    } catch {
      btnCopy.textContent = 'Copy Failed';
    }
    setTimeout(() => {
      if (btnCopy) btnCopy.textContent = 'Copy Invite Link';
    }, 1600);
  });

  btnLeave?.addEventListener('click', () => {
    sdk?.leaveRoom();
  });

  // ----------------------------------------------------------- Round lifecycle

  function startNewMultiplayerRound() {
    if (!sdk || !state.active || !isEffectiveHost()) return;
    const nextId = state.roundId + 1;
    const seed =
      nextId === 1 && state.roomSeed != null ? seedTo32(state.roomSeed) : randomSeed();
    const duration =
      state.mode === 'classic-boggle'
        ? state.roomSettings.duration > 0
          ? state.roomSettings.duration
          : 180
        : state.roomSettings.duration;
    sdk.send(
      'round:start',
      {
        roundId: nextId,
        seed,
        duration,
        countdownMs: 3000,
      },
      { claimKey: `round:${nextId}` }
    );
  }

  async function handleRoundStart(ev) {
    const p = ev.payload || {};
    const roundId = Number(p.roundId || 1);
    const seed = seedTo32(p.seed ?? state.roomSeed);
    const duration =
      typeof p.duration === 'number'
        ? p.duration
        : state.mode === 'classic-boggle'
          ? state.roomSettings.duration || 180
          : state.roomSettings.duration;
    const countdownMs = typeof p.countdownMs === 'number' ? p.countdownMs : 3000;

    resetRoundState(roundId);
    state.roomSettings.duration = duration;
    hideLobbyOverlay();
    hideModals?.();
    const resDlg = document.getElementById('results');
    if (resDlg?.open) resDlg.close();

    game.mpMode = state.mode;
    if (state.mode === 'communal-blitz') {
      game.onBeforeCommit = ({ word, score }) => {
        if (!state.active || !state.roundActive) return false;
        if (state.claimedWords.has(word)) return false;
        if (state.pendingClaims.has(word)) return false;
        state.pendingClaims.add(word);
        sdk.send(
          'word:claim',
          { roundId: state.roundId, word, pts: score.total },
          { claimKey: `r${state.roundId}:w:${word}` }
        );
        return false; // Wait for server echo
      };
    } else {
      game.onBeforeCommit = null;
    }

    updateControls();
    updateRosterStrip();

    const phaseStartMs = ev.replayed ? toEpochMs(ev.ts) : Date.now();
    await startSeededRound({
      classic: !!state.roomSettings.classic,
      size: state.roomSettings.size,
      adjacency: state.roomSettings.classic ? 'corner' : state.roomSettings.adjacency,
      duration,
      seed,
      countdown: countdownMs / 1000,
      phaseStartMs,
      syncUrl: false,
    });
  }

  // ----------------------------------------------------------- Communal Blitz

  function handleWordClaim(ev) {
    const p = ev.payload || {};
    if (Number(p.roundId) !== state.roundId) return;
    const word = String(p.word || '').toLowerCase();
    if (!word || state.claimedWords.has(word)) return;

    const board = getBoard?.();
    const boardEntry = board?.words?.get(word) || null;
    const score = boardEntry?.score || { total: Number(p.pts || 0) };
    const path = boardEntry?.path || [];
    const pts = score.total;

    const wasPending = state.pendingClaims.delete(word);
    state.claimedWords.set(word, { uid: ev.senderId, pts, seq: ev.seq });

    const prev = state.scores.get(ev.senderId) || { score: 0, count: 0 };
    state.scores.set(ev.senderId, { score: prev.score + pts, count: prev.count + 1 });

    const claimant = findPlayer(ev.senderId);

    if (ev.senderId === state.myUid) {
      game.commitWord(word, { score, path, replayed: Boolean(ev.replayed) });
    } else {
      game.blockWord(word, claimant);
      hud.addFound({ word, score, path }, claimant);
      if (!ev.replayed && wasPending) {
        toast(`Claimed by ${claimant.name}!`, 'grey');
      }
    }

    updateRosterStrip();
    if (state.roundFinished) {
      refreshResultsOverlay();
    }
  }

  // ----------------------------------------------------------- Classic Boggle

  function scheduleHeartbeat() {
    if (!state.active || state.mode !== 'classic-boggle' || !state.roundActive) return;
    const now = Date.now();
    const payload = {
      roundId: state.roundId,
      count: game.found.size,
      rawScore: game.score,
    };
    state.scores.set(state.myUid, { score: payload.rawScore, count: payload.count });
    updateRosterStrip();

    const sig = `${payload.count}:${payload.rawScore}`;
    if (sig === state.lastHeartbeatSent) return;

    const elapsed = now - state.lastHeartbeatAt;
    if (elapsed >= HEARTBEAT_MS) {
      state.lastHeartbeatAt = now;
      state.lastHeartbeatSent = sig;
      sdk.send('score:heartbeat', payload);
    } else if (!state.heartbeatTimer) {
      state.heartbeatTimer = setTimeout(() => {
        state.heartbeatTimer = null;
        scheduleHeartbeat();
      }, HEARTBEAT_MS - elapsed);
    }
  }

  function handleHeartbeat(ev) {
    const p = ev.payload || {};
    if (Number(p.roundId) !== state.roundId) return;
    state.scores.set(ev.senderId, {
      score: Number(p.rawScore || 0),
      count: Number(p.count || 0),
    });
    updateRosterStrip();
  }

  function submitClassicWords() {
    if (!sdk || !state.active || state.mode !== 'classic-boggle' || state.submittedMyRound) return;
    state.submittedMyRound = true;
    const entries = [...game.found.values()];
    if (entries.length > MAX_SUBMIT_WORDS) {
      entries.sort((a, b) => b.score.total - a.score.total);
    }
    const words = entries.slice(0, MAX_SUBMIT_WORDS).map((e) => e.word);
    const rawScore = game.score;

    if (!state.submissions.has(state.myUid)) {
      state.submissions.set(state.myUid, {
        uid: state.myUid,
        words,
        rawScore,
        seq: Number.MAX_SAFE_INTEGER,
      });
    }
    sdk.send(
      'round:submit',
      { roundId: state.roundId, words, rawScore },
      { claimKey: `r${state.roundId}:sub:${state.myUid}` }
    );
  }

  function handleRoundSubmit(ev) {
    const p = ev.payload || {};
    if (Number(p.roundId) !== state.roundId) return;
    const words = Array.isArray(p.words) ? p.words.map((w) => String(w).toLowerCase()) : [];
    state.submissions.set(ev.senderId, {
      uid: ev.senderId,
      words,
      rawScore: Number(p.rawScore || 0),
      seq: typeof ev.seq === 'number' ? ev.seq : Number.MAX_SAFE_INTEGER,
    });
    checkClassicTallyReady();
    if (state.roundFinished) {
      refreshResultsOverlay();
    }
  }

  function checkClassicTallyReady() {
    if (state.finalized || state.mode !== 'classic-boggle') return;
    const connected = state.players.filter((p) => p.connected !== false);
    const allSubmitted =
      connected.length > 0 && connected.every((p) => state.submissions.has(p.uid));
    if (allSubmitted) {
      if (state.graceTimer) {
        clearTimeout(state.graceTimer);
        state.graceTimer = null;
      }
      state.finalized = true;
    }
  }

  function buildClassicStandings() {
    const board = getBoard?.();
    const wordCounts = new Map();
    for (const sub of state.submissions.values()) {
      const unique = new Set(sub.words);
      for (const w of unique) {
        wordCounts.set(w, (wordCounts.get(w) || 0) + 1);
      }
    }

    const cancelledWords = [...wordCounts.entries()]
      .filter(([, count]) => count >= 2)
      .map(([w]) => w)
      .sort();

    const participants = decoratedPlayers();
    // Ensure any submitter who later disconnected is still represented
    for (const uid of state.submissions.keys()) {
      if (!participants.some((p) => p.uid === uid)) {
        participants.push(findPlayer(uid));
      }
    }

    const rows = participants.map((p) => {
      const sub = state.submissions.get(p.uid);
      if (!sub) {
        return {
          uid: p.uid,
          name: p.name,
          color: p.color,
          isMe: p.isMe,
          score: 0,
          uniqueCount: 0,
          totalCount: 0,
          bestUniquePts: 0,
          seq: Number.MAX_SAFE_INTEGER,
          dnf: state.finalized,
        };
      }
      const uniqueList = [...new Set(sub.words)];
      let uniqueScore = 0;
      let uniqueCount = 0;
      let bestUniquePts = 0;
      for (const w of uniqueList) {
        if ((wordCounts.get(w) || 0) === 1) {
          const pts = board?.words?.get(w)?.score?.total ?? 0;
          uniqueScore += pts;
          uniqueCount++;
          if (pts > bestUniquePts) bestUniquePts = pts;
        }
      }
      return {
        uid: p.uid,
        name: p.name,
        color: p.color,
        isMe: p.isMe,
        score: uniqueScore,
        uniqueCount,
        totalCount: uniqueList.length,
        bestUniquePts,
        seq: sub.seq,
        dnf: false,
      };
    });

    rows.sort(
      (a, b) =>
        b.score - a.score ||
        b.bestUniquePts - a.bestUniquePts ||
        a.seq - b.seq
    );

    const me = rows.find((r) => r.isMe);
    const winner = rows[0];
    const pending = !state.finalized;
    const banner = pending
      ? 'Collecting word lists from players…'
      : winner && winner.score > 0
        ? winner.isMe
          ? 'You win the round!'
          : `${winner.name} wins the round!`
        : 'Round complete — no unique words scored.';

    const host = isEffectiveHost();
    return {
      mode: 'classic-boggle',
      pending,
      banner,
      rows,
      cancelledWords,
      myFinalScore: me ? me.score : undefined,
      againLabel: host ? 'Rematch (New Board)' : 'Waiting for host…',
      againDisabled: !host,
    };
  }

  function buildBlitzStandings() {
    const participants = decoratedPlayers();
    const rows = participants.map((p) => {
      const st = state.scores.get(p.uid) || { score: 0, count: 0 };
      return {
        uid: p.uid,
        name: p.name,
        color: p.color,
        isMe: p.isMe,
        score: st.score,
        totalCount: st.count,
        uniqueCount: st.count,
        seat: p.seat ?? 99,
        dnf: false,
      };
    });

    rows.sort((a, b) => b.score - a.score || b.totalCount - a.totalCount || a.seat - b.seat);
    const me = rows.find((r) => r.isMe);
    const winner = rows[0];
    const banner =
      winner && winner.score > 0
        ? winner.isMe
          ? 'You win Communal Blitz!'
          : `${winner.name} wins Communal Blitz!`
        : 'Round complete!';

    const host = isEffectiveHost();
    return {
      mode: 'communal-blitz',
      pending: false,
      banner,
      rows,
      cancelledWords: [],
      myFinalScore: me ? me.score : undefined,
      againLabel: host ? 'Rematch (New Board)' : 'Waiting for host…',
      againDisabled: !host,
    };
  }

  function buildMpResultsData() {
    if (!state.active) return null;
    return state.mode === 'classic-boggle' ? buildClassicStandings() : buildBlitzStandings();
  }

  function refreshResultsOverlay() {
    const data = buildMpResultsData();
    if (data) updateMultiplayerStandings(data);
  }

  // ----------------------------------------------------------- Game hooks

  function onLocalWord(detail) {
    if (!state.active) return null;
    if (state.mode === 'classic-boggle') {
      scheduleHeartbeat();
      return null;
    }
    if (state.mode === 'communal-blitz') {
      return findPlayer(state.myUid);
    }
    return null;
  }

  function onGameEnd() {
    if (!state.active) return null;
    state.roundActive = false;
    state.roundFinished = true;
    if (state.mode === 'classic-boggle') {
      submitClassicWords();
      checkClassicTallyReady();
      if (!state.finalized && !state.graceTimer) {
        state.graceTimer = setTimeout(() => {
          state.graceTimer = null;
          state.finalized = true;
          refreshResultsOverlay();
        }, SUBMIT_GRACE_MS);
      }
    } else {
      state.finalized = true;
    }
    return buildMpResultsData();
  }

  function requestEndRound() {
    if (!sdk || !state.active) return false;
    if (
      state.mode === 'communal-blitz' &&
      state.roomSettings.duration <= 0 &&
      isEffectiveHost()
    ) {
      sdk.send(
        'round:end',
        { roundId: state.roundId, reason: 'host_ended' },
        { claimKey: `r${state.roundId}:end` }
      );
      return true;
    }
    return false;
  }

  function requestRematch() {
    if (!state.active || !isEffectiveHost()) return false;
    startNewMultiplayerRound();
    return true;
  }

  // ----------------------------------------------------------- SDK registration

  if (sdk) {
    sdk.registerGame({
      gameId: 'troggle',
      modes: [
        {
          id: 'classic-boggle',
          label: 'Classic Boggle (Duplicates Cancel)',
          minPlayers: 2,
          maxPlayers: 8,
          turnMode: false,
        },
        {
          id: 'communal-blitz',
          label: 'Communal Blitz (First Claim Wins)',
          minPlayers: 2,
          maxPlayers: 8,
          turnMode: false,
        },
      ],
      getSettings(modeId) {
        const classic = !!settings.classic;
        const duration =
          modeId === 'classic-boggle'
            ? settings.duration > 0
              ? settings.duration
              : 180
            : settings.duration;
        return {
          classic,
          size: classic ? (settings.size === 5 ? 5 : 4) : settings.size,
          adjacency: classic ? 'corner' : settings.adjacency,
          duration,
        };
      },
      applyRoomConfig(cfg) {
        clearTimers();
        state.active = true;
        state.roomId = cfg.roomId;
        state.mode = cfg.mode === 'communal-blitz' ? 'communal-blitz' : 'classic-boggle';
        state.hostId = cfg.hostId || null;
        state.myUid = cfg.myUid || null;
        state.roomSeed = cfg.seed ?? null;
        state.players = Array.isArray(cfg.players) ? cfg.players.slice() : [];
        state.replaying = true;
        state.roundId = 0;
        state.roundActive = false;
        state.roundFinished = false;
        state.scores = new Map();
        for (const p of state.players) {
          state.scores.set(p.uid, { score: 0, count: 0 });
        }

        const rc = cfg.settings || {};
        const classic = !!rc.classic;
        const size = classic ? (rc.size === 5 ? 5 : 4) : Number(rc.size) || 4;
        const adjacency = classic ? 'corner' : rc.adjacency || 'corner';
        let duration = typeof rc.duration === 'number' ? rc.duration : 180;
        if (state.mode === 'classic-boggle' && duration <= 0) duration = 180;

        state.roomSettings = { classic, size, adjacency, duration };
        Object.assign(settings, state.roomSettings);

        game.mpMode = state.mode;
        game.reset();
        hud.setLoading(false);
        hideModals?.();
        updateControls();
        updateRosterStrip();
      },
      onPresence({ players }) {
        if (!state.active) return;
        state.players = Array.isArray(players) ? players.slice() : state.players;
        for (const p of state.players) {
          if (!state.scores.has(p.uid)) {
            state.scores.set(p.uid, { score: 0, count: 0 });
          }
        }
        updateControls();
        updateRosterStrip();
        if (state.roundId === 0) {
          renderLobbyPlayers();
        } else if (state.roundFinished) {
          checkClassicTallyReady();
          refreshResultsOverlay();
        }
      },
      onEvent(ev) {
        eventQueue = eventQueue
          .then(async () => {
            if (!state.active) return;
            if (ev.type === 'round:start') {
              await handleRoundStart(ev);
            } else if (ev.type === 'word:claim') {
              handleWordClaim(ev);
            } else if (ev.type === 'score:heartbeat') {
              handleHeartbeat(ev);
            } else if (ev.type === 'round:submit') {
              handleRoundSubmit(ev);
            } else if (ev.type === 'round:end') {
              const p = ev.payload || {};
              if (Number(p.roundId) === state.roundId && game.state !== STATE.RESULTS) {
                game.end();
              }
            }
          })
          .catch((err) => {
            console.error('[troggle mp] event error:', err);
          });
      },
      onReplayEnd() {
        eventQueue = eventQueue.then(() => {
          state.replaying = false;
          if (!state.active) return;
          if (state.roundId === 0) {
            showLobbyOverlay();
          } else {
            updateRosterStrip();
            if (state.roundFinished) {
              checkClassicTallyReady();
              refreshResultsOverlay();
            }
          }
        });
      },
      onError(err) {
        const code = err?.code || '';
        if (code === 'already_claimed') {
          if (state.pendingClaims.size > 0) {
            const first = state.pendingClaims.values().next().value;
            state.pendingClaims.delete(first);
            const info = state.claimedWords.get(first);
            if (info) {
              toast(`Claimed by ${findPlayer(info.uid).name}!`, 'grey');
            } else {
              toast('Already claimed!', 'grey');
            }
          } else {
            toast('Already claimed!', 'grey');
          }
        } else if (code === 'room_full' || code === 'room_closed' || code === 'banned') {
          toast(`Room error: ${code.replace(/_/g, ' ')}`, 'warn');
        }
      },
      onDisconnect() {
        if (state.active) {
          toast('Connection lost — reconnecting…', 'warn');
        }
      },
      onRoomClosed(info) {
        toast(`Room closed (${info?.reason || 'ended'})`, 'grey');
      },
      onLeave() {
        clearTimers();
        state.active = false;
        state.roomId = null;
        state.roundId = 0;
        state.roundActive = false;
        state.roundFinished = false;
        state.players = [];
        state.scores.clear();
        state.claimedWords.clear();
        state.pendingClaims.clear();
        state.submissions.clear();

        game.mpMode = null;
        game.onBeforeCommit = null;
        hideLobbyOverlay();
        hud.setLoading(false);
        hud.renderMultiplayerRoster(null);
        hud.setMultiplayerControls({ active: false, canEnd: true });
        updateMultiplayerStandings(null);
        const resDlg = document.getElementById('results');
        if (resDlg?.open) resDlg.close();
        game.reset();
        onLeaveToSolo?.();
      },
    });
  }

  return {
    isActive: () => state.active,
    getMode: () => (state.active ? state.mode : null),
    isHost: () => isEffectiveHost(),
    onLocalWord,
    onGameEnd,
    requestEndRound,
    requestRematch,
  };
}

export default initMultiplayer;
