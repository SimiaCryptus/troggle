/** results.js — end-of-round screen (§7): score, best word, misses, share. */

const $ = (id) => document.getElementById(id);

function lengthBars(words) {
  const buckets = new Map();
  for (const w of words) {
    const l = Math.min(9, w.word.length);
    buckets.set(l, (buckets.get(l) ?? 0) + 1);
  }
  return [...buckets.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([len, n]) => `${len === 9 ? '9+' : len}: ${'▪'.repeat(Math.min(20, n))} ${n}`)
    .join('\n');
}

function shareText(results) {
  const found = results.found.length;
  const possible = results.possible ?? '?';
  const grid = lengthBars(results.found).split('\n').join('\n');
  const boardTag = results.classic
    ? `Troggle Classic ${results.size}×${results.size}`
    : `Troggle ${results.size}³`;
  return [
    `${boardTag} · ★${results.score}`,
    `${found}/${possible} words · best ${results.best ? results.best.word.toUpperCase() : '—'}`,
    grid,
    results.seedString ?? '',
  ]
    .filter(Boolean)
    .join('\n');
}

export function updateMultiplayerStandings(mp) {
  const box = $('res-mp-standings');
  if (!box) return;
  if (!mp) {
    box.classList.add('hidden');
    box.innerHTML = '';
    return;
  }
  box.classList.remove('hidden');
  box.innerHTML = '';

  const banner = document.createElement('p');
  banner.className = 'res-mp-banner';
  banner.textContent = mp.banner || '';
  box.appendChild(banner);

  if (mp.rows && mp.rows.length) {
    const table = document.createElement('table');
    table.className = 'res-mp-table';
    const isClassic = mp.mode === 'classic-boggle';
    table.innerHTML = `<thead><tr><th>#</th><th>Player</th><th class="num">${isClassic ? 'Unique' : 'Words'}</th><th class="num">Score</th></tr></thead>`;
    const tbody = document.createElement('tbody');
    mp.rows.forEach((row, idx) => {
      const tr = document.createElement('tr');
      if (row.isMe) tr.classList.add('is-me');
      if (idx === 0 && !mp.pending && row.score > 0) tr.classList.add('is-winner');

      const tdRank = document.createElement('td');
      tdRank.textContent = String(idx + 1);

      const tdName = document.createElement('td');
      const dot = document.createElement('span');
      dot.className = 'mp-dot';
      dot.style.background = row.color || 'var(--accent)';
      dot.style.display = 'inline-block';
      dot.style.marginRight = '6px';
      tdName.appendChild(dot);
      tdName.appendChild(
        document.createTextNode(
          `${row.name}${row.isMe ? ' (you)' : ''}${row.dnf ? ' · DNF' : ''}`
        )
      );

      const tdWords = document.createElement('td');
      tdWords.className = 'num';
      tdWords.textContent = isClassic
        ? `${row.uniqueCount}/${row.totalCount}`
        : String(row.totalCount);

      const tdScore = document.createElement('td');
      tdScore.className = 'num';
      tdScore.textContent = String(row.score);

      tr.append(tdRank, tdName, tdWords, tdScore);
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    box.appendChild(table);
  }

  if (mp.cancelledWords && mp.cancelledWords.length) {
    const wrap = document.createElement('div');
    wrap.className = 'res-mp-cancelled';
    const lbl = document.createElement('div');
    lbl.textContent = `Cancelled duplicate words (${mp.cancelledWords.length}):`;
    wrap.appendChild(lbl);
    const list = document.createElement('div');
    list.className = 'res-mp-cancelled-words';
    for (const w of mp.cancelledWords) {
      const pill = document.createElement('span');
      pill.className = 'res-mp-cancelled-word';
      pill.textContent = w.toUpperCase();
      list.appendChild(pill);
    }
    wrap.appendChild(list);
    box.appendChild(wrap);
  }

  if (typeof mp.myFinalScore === 'number') {
    const scoreEl = $('res-score');
    if (scoreEl) scoreEl.textContent = String(mp.myFinalScore);
  }

  const again = $('btn-again');
  if (again && mp.againLabel != null) {
    again.textContent = mp.againLabel;
    again.disabled = Boolean(mp.againDisabled);
  }
}

export function showResults(results, { onAgain, onResume, onLobby, onReplay, mp = null } = {}) {
  const dlg = $('results');
  const title = $('res-title');
  if (title) {
    title.textContent = results.timeUp ? "Time's up!" : 'Round Finished!';
  }
  $('res-score').textContent = String(results.score);
  $('res-stats').textContent =
    `${results.found.length} words${results.possible ? ` of ${results.possible} possible` : ''} · ` +
    `${results.wordsPerMinute.toFixed(1)} wpm · ${results.misses} misses · ` +
    (results.classic ? `Classic ${results.size}×${results.size} (8-neighbor)` : `${results.adjacency} adjacency`);

  const bestBox = $('res-best');
  bestBox.innerHTML = '';
  if (results.best) {
    const b = document.createElement('p');
    b.innerHTML = `Best: <strong>${results.best.word.toUpperCase()}</strong> for ${results.best.score.total} pts`;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = 'replay path';
    btn.className = 'tool';
    btn.addEventListener('click', () => onReplay?.(results.best.path));
    b.appendChild(document.createTextNode(' '));
    b.appendChild(btn);
    bestBox.appendChild(b);
  }
  const details = $('res-missed-details');
  if (details) {
    details.open = false; // Hidden by default to avoid spoilers
  }


  const list = $('res-missed');
  list.innerHTML = '';
  const missed = results.missed.slice(0, 120);
  $('res-missed-count').textContent = results.missed.length
    ? `(${results.missed.length}${missed.length < results.missed.length ? `, top ${missed.length}` : ''})`
    : '';
  for (const m of missed) {
    const li = document.createElement('li');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.innerHTML = `${m.word.toUpperCase()}<b>${m.score.total}</b>`;
    btn.addEventListener('click', () => onReplay?.(m.path));
    li.appendChild(btn);
    list.appendChild(li);
  }
  const resume = $('btn-resume');
  if (resume) {
    const allFound = results.possible != null && results.found.length >= results.possible;
    resume.style.display = mp || allFound ? 'none' : '';
    resume.onclick = () => {
      dlg.close();
      onResume?.();
    };
  }

  const again = $('btn-again');
  const share = $('btn-share');
  const lobby = $('btn-lobby');
  if (again) {
    again.textContent = mp ? (mp.againLabel || 'Rematch') : 'Play again';
    again.disabled = Boolean(mp && mp.againDisabled);
    again.onclick = () => {
      if (again.disabled) return;
      dlg.close();
      onAgain?.();
    };
  }
  if (lobby) {
    lobby.style.display = mp ? 'none' : '';
    lobby.onclick = () => {
      dlg.close();
      onLobby?.();
    };
  }
  updateMultiplayerStandings(mp);
  share.onclick = async () => {
    const text = shareText(results);
    try {
      if (navigator.share) await navigator.share({ text });
      else await navigator.clipboard.writeText(text);
      share.textContent = 'copied!';
    } catch {
      share.textContent = 'copy failed';
    }
    setTimeout(() => {
      share.textContent = 'Share';
    }, 1600);
  };

  if (!dlg.open) dlg.showModal();
}

export default showResults;