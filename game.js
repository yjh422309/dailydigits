'use strict';
/* DailyDigits — daily 4-digit code guessing game.
   Same puzzle for everyone on a given calendar day (date-seeded).
   Pure-logic helpers are kept DOM-free so they can be unit-tested in Node. */

/* ---------- Seeded daily puzzle ---------- */

// Local calendar date as YYYY-MM-DD (the puzzle day, user's timezone).
function todayKey(d) {
  d = d || new Date();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return d.getFullYear() + '-' + m + '-' + day;
}

function hashSeed(str) {
  let h = 2166136261; // FNV-1a
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The day's secret code: 4 unique digits (leading zero allowed — it's a code, not a number).
function dailyAnswer(dateKey) {
  const rng = mulberry32(hashSeed('DailyDigits:' + dateKey));
  const digits = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
  for (let i = digits.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const t = digits[i]; digits[i] = digits[j]; digits[j] = t;
  }
  return digits.slice(0, 4);
}

// Two-pass scoring so repeated digits in a guess are handled fairly.
// Returns array of 'correct' | 'present' | 'absent' per position.
function scoreGuess(answer, guess) {
  const res = new Array(4).fill('absent');
  const remaining = {};
  for (let i = 0; i < 4; i++) {
    if (guess[i] === answer[i]) res[i] = 'correct';
    else remaining[answer[i]] = (remaining[answer[i]] || 0) + 1;
  }
  for (let i = 0; i < 4; i++) {
    if (res[i] === 'correct') continue;
    if (remaining[guess[i]] > 0) { res[i] = 'present'; remaining[guess[i]]--; }
  }
  return res;
}

function buildShareText(dateKey, rows, won, streak) {
  const emoji = { correct: '🟩', present: '🟨', absent: '⬛' };
  const score = won ? rows.length + '/6' : 'X/6';
  let out = 'DailyDigits ' + dateKey + ' · ' + score;
  if (streak > 1) out += ' · 🔥' + streak;
  out += '\n';
  out += rows.map(r => r.map(s => emoji[s]).join('')).join('\n');
  return out;
}

/* ---------- Persistent state (localStorage) ---------- */

const SAVE_KEY = 'dailydigits_save_v1';
const STATS_KEY = 'dailydigits_stats_v1';

function loadJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (e) { return fallback; }
}
function storeJSON(key, val) {
  try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) { /* private mode */ }
}

function defaultStats() {
  return { played: 0, wins: 0, currentStreak: 0, maxStreak: 0, lastPlayedDate: null, lastWinDate: null, dist: [0, 0, 0, 0, 0, 0] };
}

function prevDayKey(dateKey) {
  const parts = dateKey.split('-').map(Number);
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  d.setDate(d.getDate() - 1);
  return todayKey(d);
}

// Record a finished game into stats (called exactly once per day).
function recordResult(stats, dateKey, won, guessCount) {
  stats.played += 1;
  stats.lastPlayedDate = dateKey;
  if (won) {
    stats.wins += 1;
    stats.dist[guessCount - 1] += 1;
    stats.currentStreak = (stats.lastWinDate === prevDayKey(dateKey)) ? stats.currentStreak + 1 : 1;
    stats.maxStreak = Math.max(stats.maxStreak, stats.currentStreak);
    stats.lastWinDate = dateKey;
  } else {
    stats.currentStreak = 0;
  }
  return stats;
}

/* ---------- Game / UI ---------- */

const MAX_GUESSES = 6;
const state = {
  dateKey: todayKey(),
  answer: null,
  guesses: [],   // array of digit arrays
  results: [],   // array of score arrays
  current: '',   // digits typed in the active row (string)
  over: false,
  won: false,
};

const els = {};
function $(id) { return document.getElementById(id); }

function showMessage(text, kind) {
  els.message.textContent = text || '';
  els.message.className = 'message' + (kind ? ' ' + kind : '');
}

function renderBoard() {
  els.board.innerHTML = '';
  for (let r = 0; r < MAX_GUESSES; r++) {
    const row = document.createElement('div');
    row.className = 'row';
    row.id = 'row-' + r;
    for (let c = 0; c < 4; c++) {
      const tile = document.createElement('div');
      tile.className = 'tile';
      if (state.results[r]) {
        tile.textContent = state.guesses[r][c];
        tile.classList.add(state.results[r][c]);
      } else if (r === state.guesses.length && !state.over) {
        const ch = state.current[c];
        if (ch !== undefined) { tile.textContent = ch; tile.classList.add('filled'); }
      }
      row.appendChild(tile);
    }
    els.board.appendChild(row);
  }
  renderPad();
}

function renderPad() {
  // Best-known status per digit, for keypad coloring.
  const rank = { absent: 1, present: 2, correct: 3 };
  const best = {};
  state.guesses.forEach((g, ri) => {
    g.forEach((d, ci) => {
      const s = state.results[ri][ci];
      if (!best[d] || rank[s] > rank[best[d]]) best[d] = s;
    });
  });
  document.querySelectorAll('.pad button[data-key]').forEach(btn => {
    const k = btn.dataset.key;
    btn.classList.remove('k-correct', 'k-present', 'k-absent');
    if (/^[0-9]$/.test(k) && best[k]) btn.classList.add('k-' + best[k]);
  });
}

function renderMeta() {
  const parts = state.dateKey.split('-').map(Number);
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  els.dateLabel.textContent = d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  const stats = loadJSON(STATS_KEY, defaultStats());
  els.streakLabel.textContent = '🔥 ' + stats.currentStreak;
}

function tickCountdown() {
  const now = new Date();
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0);
  let s = Math.max(0, Math.floor((midnight - now) / 1000));
  const hh = String(Math.floor(s / 3600)).padStart(2, '0');
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  els.nextLabel.textContent = 'Next in ' + hh + ':' + mm + ':' + ss;
  if (todayKey() !== state.dateKey) location.reload(); // rolled over to a new day
}

function saveProgress() {
  storeJSON(SAVE_KEY, {
    dateKey: state.dateKey,
    guesses: state.guesses,
    results: state.results,
    over: state.over,
    won: state.won,
  });
}

function finishGame(won) {
  state.over = true;
  state.won = won;
  let stats = loadJSON(STATS_KEY, defaultStats());
  if (stats.lastPlayedDate !== state.dateKey) {
    stats = recordResult(stats, state.dateKey, won, state.guesses.length);
    storeJSON(STATS_KEY, stats);
  }
  saveProgress();
  renderMeta();
  showResult(stats);
}

function showResult(stats) {
  const share = buildShareText(state.dateKey, state.results, state.won, stats.currentStreak);
  els.resultTitle.textContent = state.won
    ? ['Brilliant!', 'Nailed it!', 'Sharp mind!'][Math.min(state.guesses.length - 1, 2)] + ' Solved in ' + state.guesses.length + '/6'
    : 'Out of tries — the code was ' + state.answer.join('');
  els.resultStats.textContent =
    'Played ' + stats.played + ' · Win ' + (stats.played ? Math.round(100 * stats.wins / stats.played) : 0) +
    '% · Streak ' + stats.currentStreak + ' · Best ' + stats.maxStreak;
  els.sharePreview.textContent = share;
  els.resultPanel.classList.remove('hidden');
  showMessage(state.won ? '🎉 You cracked today\'s code!' : 'Tomorrow\'s a new code. Come back!', state.won ? 'good' : '');
}

function submitGuess() {
  if (state.over) return;
  if (state.current.length < 4) {
    shakeRow(state.guesses.length);
    showMessage('Enter 4 digits first.', 'error');
    return;
  }
  const guess = state.current.split('').map(Number);
  const result = scoreGuess(state.answer, guess);
  state.guesses.push(guess);
  state.results.push(result);
  state.current = '';
  saveProgress();
  renderBoard();
  if (result.every(s => s === 'correct')) {
    finishGame(true);
  } else if (state.guesses.length >= MAX_GUESSES) {
    finishGame(false);
  } else {
    const left = MAX_GUESSES - state.guesses.length;
    showMessage(left + (left === 1 ? ' try' : ' tries') + ' left.');
  }
}

function shakeRow(r) {
  const row = $('row-' + r);
  if (!row) return;
  row.classList.remove('shake');
  void row.offsetWidth;
  row.classList.add('shake');
}

function inputKey(key) {
  if (state.over) return;
  if (key === 'enter') { submitGuess(); return; }
  if (key === 'back') { state.current = state.current.slice(0, -1); renderBoard(); return; }
  if (/^[0-9]$/.test(key) && state.current.length < 4) {
    state.current += key;
    renderBoard();
    const row = $('row-' + state.guesses.length);
    if (row) {
      const tile = row.children[state.current.length - 1];
      tile.classList.remove('pop'); void tile.offsetWidth; tile.classList.add('pop');
    }
  }
}

function init() {
  els.board = $('board');
  els.message = $('message');
  els.dateLabel = $('dateLabel');
  els.streakLabel = $('streakLabel');
  els.nextLabel = $('nextLabel');
  els.resultPanel = $('resultPanel');
  els.resultTitle = $('resultTitle');
  els.resultStats = $('resultStats');
  els.sharePreview = $('sharePreview');

  state.answer = dailyAnswer(state.dateKey);

  // Restore today's in-progress / finished game.
  const save = loadJSON(SAVE_KEY, null);
  if (save && save.dateKey === state.dateKey) {
    state.guesses = save.guesses || [];
    state.results = save.results || [];
    state.over = !!save.over;
    state.won = !!save.won;
  }

  renderMeta();
  renderBoard();
  tickCountdown();
  setInterval(tickCountdown, 1000);

  if (state.over) {
    showResult(loadJSON(STATS_KEY, defaultStats()));
  } else if (state.guesses.length > 0) {
    showMessage('Welcome back — ' + (MAX_GUESSES - state.guesses.length) + ' tries left today.');
  }

  document.querySelectorAll('.pad button[data-key]').forEach(btn => {
    btn.addEventListener('click', () => inputKey(btn.dataset.key));
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Enter') inputKey('enter');
    else if (e.key === 'Backspace') inputKey('back');
    else if (/^[0-9]$/.test(e.key)) inputKey(e.key);
  });

  $('shareBtn').addEventListener('click', async () => {
    const text = els.sharePreview.textContent;
    try {
      await navigator.clipboard.writeText(text);
      $('shareBtn').textContent = '✅ Copied!';
    } catch (err) {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); $('shareBtn').textContent = '✅ Copied!'; }
      catch (e2) { $('shareBtn').textContent = 'Copy failed — long-press the text'; }
      ta.remove();
    }
    setTimeout(() => { $('shareBtn').textContent = '📋 Copy Result'; }, 2000);
  });
}

if (typeof document !== 'undefined') {
  document.addEventListener('DOMContentLoaded', init);
}

// Exported for Node-based smoke tests.
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { todayKey, hashSeed, dailyAnswer, scoreGuess, buildShareText, recordResult, defaultStats, prevDayKey };
}
