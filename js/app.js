// Cribbage-Rules! user interface, bot mode and online (peer-to-peer) mode.
import { Game, rank, suit, RANK_NAMES, SUIT_SYMBOLS, WIN_SCORE } from './engine.js';
import { chooseDiscard, choosePlay } from './bot.js';

const $ = (id) => document.getElementById(id);
const PEER_PREFIX = 'cribbage-rules-';
// Optional override (e.g. a self-hosted PeerJS server); defaults to the free PeerJS cloud server.
const PEER_OPTIONS = window.PEER_OPTIONS || {};
const params = new URLSearchParams(location.search);
const joinCode = params.get('join');

let controller = null; // { send(action), leave(), label }
let view = null; // latest view of the game for this player
let selected = new Set();
let lastToastKey = null;

/* ---------------- Card rendering ---------------- */

function cardEl(c, opts = {}) {
  const el = document.createElement('div');
  if (c == null) {
    el.className = 'card back';
    return el;
  }
  const red = suit(c) === 1 || suit(c) === 2;
  el.className = `card${red ? ' red' : ''}`;
  const r = RANK_NAMES[rank(c)];
  const s = SUIT_SYMBOLS[suit(c)];
  el.innerHTML = `<span class="corner">${r}<br>${s}</span><span class="pip">${s}</span><span class="corner br">${r}<br>${s}</span>`;
  el.dataset.card = c;
  if (opts.small) el.classList.add('small');
  return el;
}

function fill(container, cards, opts = {}) {
  container.replaceChildren(...cards.map((c) => cardEl(c, opts)));
}

/* ---------------- Rendering ---------------- */

function render(v) {
  view = v;
  const me = v.you;
  const opp = 1 - me;
  // Drop selections that are no longer valid.
  if (v.phase !== 'discard' || v.discarded[me]) selected.clear();
  selected.forEach((c) => { if (!v.hand.includes(c)) selected.delete(c); });

  renderBoard(v);

  const dealerTag = (p) => (v.dealer === p ? ' <span class="tag">dealer</span>' : '');
  $('opp-label').innerHTML = `${esc(v.names[opp])}${dealerTag(opp)}`;
  $('me-label').innerHTML = `${esc(v.names[me])} (you)${dealerTag(me)}`;

  // Opponent's cards: face down, or revealed in the show.
  const oppShow = v.show && v.show.find((s) => s.p === opp && !s.crib);
  if (oppShow) fill($('opp-hand'), oppShow.cards, { small: true });
  else fill($('opp-hand'), Array(v.oppCards).fill(null), { small: true });

  // Starter and crib.
  $('starter').replaceChildren(cardEl(v.starter == null ? null : v.starter));
  $('crib-label').textContent = v.dealer === me ? 'Your crib' : `${v.names[opp]}'s crib`;
  const cribShow = v.show && v.show.find((s) => s.crib);
  if (cribShow) fill($('crib'), cribShow.cards, { small: true });
  else $('crib').replaceChildren(v.cribCount ? stackEl(v.cribCount) : emptySlot());

  // Pegging pile.
  $('count').textContent = v.count;
  const pile = $('pile');
  pile.replaceChildren(...v.seq.map((c) => {
    const el = cardEl(c, { small: true });
    const who = [...v.played].reverse().find((x) => x.c === c);
    if (who && who.p === me) el.classList.add('mine');
    return el;
  }));
  if (!v.seq.length) pile.append(emptySlot('Play cards here'));

  // My hand.
  const handCards = v.phase === 'show' || (v.phase === 'gameover' && v.show) ? (v.kept || v.hand) : v.hand;
  const hand = $('my-hand');
  hand.replaceChildren(...handCards.map((c) => {
    const el = cardEl(c);
    if (v.phase === 'discard' && !v.discarded[me]) {
      el.classList.add('clickable');
      if (selected.has(c)) el.classList.add('selected');
      el.onclick = () => toggleSelect(c);
    } else if (v.phase === 'play' && v.turn === me) {
      if (v.canPlay.includes(c)) {
        el.classList.add('clickable');
        el.onclick = () => controller.send({ type: 'play', card: c });
      } else el.classList.add('disabled');
    }
    return el;
  }));

  renderStatus(v);
  renderToast(v);
  renderLog(v);
  renderOverlay(v);
}

function stackEl(n) {
  const wrap = document.createElement('div');
  wrap.className = 'stack';
  wrap.append(cardEl(null, { small: true }));
  const b = document.createElement('span');
  b.className = 'stack-count';
  b.textContent = n;
  wrap.append(b);
  return wrap;
}

function emptySlot(text = '') {
  const el = document.createElement('div');
  el.className = 'slot';
  el.textContent = text;
  return el;
}

function renderBoard(v) {
  const board = $('board');
  const rows = [v.you, 1 - v.you].map((p) => {
    const front = (v.scores[p] / WIN_SCORE) * 100;
    const back = (v.prevScores[p] / WIN_SCORE) * 100;
    return `<div class="track-row p${p === v.you ? 'me' : 'opp'}">
      <div class="track-name">${esc(v.names[p])}</div>
      <div class="track">
        <div class="track-fill" style="width:${front}%"></div>
        <div class="peg back-peg" style="left:${back}%"></div>
        <div class="peg" style="left:${front}%"></div>
      </div>
      <div class="track-score">${v.scores[p]}</div>
    </div>`;
  });
  board.innerHTML = rows.join('') + `<div class="track-marks"><span>0</span><span>30</span><span>60</span><span>90</span><span>121</span></div>`;
}

function renderStatus(v) {
  const me = v.you;
  const opp = 1 - me;
  const btn = $('action-btn');
  btn.classList.add('hidden');
  let text = '';
  if (v.phase === 'discard') {
    if (!v.discarded[me]) {
      const whose = v.dealer === me ? 'your' : `${v.names[opp]}'s`;
      text = `Pick 2 cards to throw into ${whose} crib.`;
      btn.textContent = `Throw ${selected.size}/2 to crib`;
      btn.disabled = selected.size !== 2;
      btn.classList.remove('hidden');
      btn.onclick = () => {
        if (selected.size === 2) controller.send({ type: 'discard', cards: [...selected] });
      };
    } else text = `Waiting for ${v.names[opp]} to throw to the crib…`;
  } else if (v.phase === 'play') {
    text = v.turn === me ? 'Your turn: play a card.' : `${v.names[opp]} is playing…`;
  } else if (v.phase === 'show') {
    text = 'Counting the hands.';
  } else if (v.phase === 'gameover') {
    text = v.winner === me ? 'You won!' : `${v.names[opp]} won.`;
  }
  $('status').textContent = text;
  $('status').classList.toggle('your-turn', (v.phase === 'play' && v.turn === me) || (v.phase === 'discard' && !v.discarded[me]));
}

function renderToast(v) {
  const ev = v.lastEvent;
  const key = `${v.handNo}:${v.played.length}`;
  if (v.phase === 'discard') $('toast').classList.add('hidden');
  if (!ev || !ev.items.length || key === lastToastKey || v.phase === 'discard') return;
  lastToastKey = key;
  const pts = ev.items.reduce((a, i) => a + i.pts, 0);
  const t = $('toast');
  t.textContent = `${ev.p === v.you ? 'You' : v.names[ev.p]} +${pts}: ${ev.items.map((i) => i.label).join(', ')}`;
  t.classList.remove('hidden');
  t.classList.remove('pop');
  void t.offsetWidth;
  t.classList.add('pop');
  clearTimeout(renderToast.timer);
  renderToast.timer = setTimeout(() => t.classList.add('hidden'), 2200);
}

function renderLog(v) {
  const ul = $('log');
  ul.replaceChildren(...v.log.map((line) => {
    const li = document.createElement('li');
    li.textContent = line;
    if (line.startsWith('—')) li.className = 'hand-start';
    return li;
  }));
  ul.scrollTop = ul.scrollHeight;
}

function renderOverlay(v) {
  const ov = $('overlay');
  const card = $('overlay-card');
  if (v.phase !== 'show' && v.phase !== 'gameover') {
    ov.classList.add('hidden');
    return;
  }
  ov.classList.remove('hidden');
  const me = v.you;
  let html = '';
  if (v.phase === 'gameover') {
    const won = v.winner === me;
    html += `<h2 class="${won ? 'win' : 'lose'}">${won ? '🏆 You win!' : `${esc(v.names[v.winner])} wins`}</h2>`;
    html += `<p class="final">${esc(v.names[me])} ${v.scores[me]} · ${esc(v.names[1 - me])} ${v.scores[1 - me]}</p>`;
    const loser = 1 - v.winner;
    if (v.scores[loser] < 91) html += `<p class="skunk">${v.scores[loser] < 61 ? 'Double skunk!' : 'Skunk!'}</p>`;
  } else {
    html += `<h2>The show</h2>`;
  }
  if (v.show) {
    html += `<div class="show-starter"><span class="mini-label">Starter</span><div class="cards" id="ov-starter"></div></div>`;
    v.show.forEach((part, i) => {
      html += `<div class="show-part${part.counted ? '' : ' uncounted'}">
        <div class="show-head"><b>${esc(part.label)}</b><span class="pts">${part.counted ? part.score.total : '—'}</span></div>
        <div class="cards" id="ov-cards-${i}"></div>
        <ul class="breakdown">${part.score.items.length ? part.score.items.map((it) => `<li><span>${it.label}${it.cards ? ` <small>${it.cards.map(name).join(' ')}</small>` : ''}</span><span>${it.pts}</span></li>`).join('') : '<li class="muted"><span>Nineteen: nothing to count</span><span>0</span></li>'}</ul>
      </div>`;
    });
  }
  if (v.phase === 'show') {
    const waiting = v.ready[me];
    html += `<button id="next-btn" class="btn primary big"${waiting ? ' disabled' : ''}>${waiting ? `Waiting for ${esc(v.names[1 - me])}…` : 'Next hand'}</button>`;
  } else {
    html += `<div class="row-btns"><button id="rematch-btn" class="btn primary big">Play again</button><button id="lobby-btn" class="btn big ghost">Back to menu</button></div>`;
  }
  card.innerHTML = html;
  if (v.show) {
    fill($('ov-starter'), [v.starter], { small: true });
    v.show.forEach((part, i) => fill($(`ov-cards-${i}`), part.cards, { small: true }));
  }
  const nb = $('next-btn');
  if (nb) nb.onclick = () => controller.send({ type: 'next' });
  const rb = $('rematch-btn');
  if (rb) rb.onclick = () => controller.send({ type: 'rematch' });
  const lb = $('lobby-btn');
  if (lb) lb.onclick = leaveGame;
}

function name(c) {
  return RANK_NAMES[rank(c)] + SUIT_SYMBOLS[suit(c)];
}

function esc(s) {
  return String(s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
}

function toggleSelect(c) {
  if (selected.has(c)) selected.delete(c);
  else if (selected.size < 2) selected.add(c);
  else {
    selected.delete([...selected][0]);
    selected.add(c);
  }
  render(view);
}

function banner(text, kind = '') {
  const b = $('banner');
  if (!text) {
    b.classList.add('hidden');
    return;
  }
  b.className = `banner ${kind}`;
  b.innerHTML = text;
}

/* ---------------- Screens ---------------- */

function showScreen(which) {
  $('lobby').classList.toggle('hidden', which !== 'lobby');
  $('game').classList.toggle('hidden', which !== 'game');
  $('leave-btn').classList.toggle('hidden', which !== 'game');
}

function playerName() {
  const n = $('name-input').value.trim().slice(0, 16) || 'Player';
  localStorage.setItem('cribName', n);
  return n;
}

function lobbyError(msg) {
  const e = $('lobby-error');
  e.textContent = msg || '';
  e.classList.toggle('hidden', !msg);
}

function leaveGame() {
  if (controller) controller.leave();
  controller = null;
  view = null;
  banner('');
  $('mode-label').textContent = '';
  history.replaceState(null, '', location.pathname);
  $('join-box').classList.add('hidden');
  $('menu-box').classList.remove('hidden');
  $('wait-box').classList.add('hidden');
  showScreen('lobby');
}

/* ---------------- Bot mode ---------------- */

function startBotGame() {
  const game = new Game([playerName(), 'Bot']);
  let timer = null;
  const BOT = 1;
  const update = () => {
    render(game.view(0));
    clearTimeout(timer);
    if (game.phase === 'discard' && !game.discarded[BOT]) {
      timer = setTimeout(() => { game.apply(BOT, { type: 'discard', cards: chooseDiscard(game.hands[BOT], game.dealer === BOT) }); update(); }, 700);
    } else if (game.phase === 'play' && game.turn === BOT) {
      timer = setTimeout(() => { game.apply(BOT, { type: 'play', card: choosePlay(game.hands[BOT], game.seq, game.count) }); update(); }, 1000);
    } else if (game.phase === 'show' && !game.ready[BOT]) {
      game.apply(BOT, { type: 'next' });
      render(game.view(0));
    }
  };
  controller = {
    send(action) {
      const err = game.apply(0, action);
      if (err) flashError(err);
      update();
    },
    leave() { clearTimeout(timer); },
  };
  $('mode-label').textContent = 'vs Bot';
  showScreen('game');
  update();
}

function flashError(msg) {
  const s = $('status');
  s.textContent = msg;
  s.classList.add('err');
  setTimeout(() => s.classList.remove('err'), 1200);
}

/* ---------------- Online mode (PeerJS, host runs the game) ---------------- */

function randomCode() {
  const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
  let s = '';
  for (let i = 0; i < 6; i++) s += chars[Math.floor(Math.random() * chars.length)];
  return s;
}

function needPeer() {
  if (typeof window.Peer !== 'function') {
    lobbyError('Online play could not load. Check your connection and refresh.');
    return false;
  }
  return true;
}

function startHost() {
  if (!needPeer()) return;
  lobbyError('');
  const myName = playerName();
  const code = randomCode();
  const peer = new window.Peer(PEER_PREFIX + code, PEER_OPTIONS);
  let conn = null;
  let game = null;
  let started = false;

  const link = `${location.origin}${location.pathname}?join=${code}`;
  $('invite-link').value = link;
  $('menu-box').classList.add('hidden');
  $('wait-box').classList.remove('hidden');
  $('wait-status').textContent = 'Setting up your game…';

  const broadcast = () => {
    render(game.view(0));
    if (conn && conn.open) conn.send({ type: 'view', view: game.view(1) });
  };

  peer.on('open', () => { $('wait-status').textContent = 'Waiting for your friend to join…'; });
  peer.on('error', (err) => {
    if (err.type === 'unavailable-id') { peer.destroy(); startHost(); return; }
    if (!started) lobbyError(`Couldn't start an online game (${err.type}). Try again.`);
    else banner(`Connection problem: ${esc(err.type)}`, 'warn');
  });
  peer.on('connection', (c) => {
    if (conn && conn.open) { c.on('open', () => { c.send({ type: 'full' }); setTimeout(() => c.close(), 500); }); return; }
    conn = c;
    c.on('data', (msg) => {
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'hello') {
        const guestName = String(msg.name || 'Friend').slice(0, 16);
        if (!game) {
          game = new Game([myName, guestName]);
          started = true;
          $('mode-label').textContent = `Online vs ${guestName}`;
          showScreen('game');
        } else banner('');
        broadcast();
      } else if (msg.type === 'action' && game) {
        const err = game.apply(1, msg.action);
        if (err) c.send({ type: 'error', error: err });
        broadcast();
      }
    });
    c.on('close', () => {
      if (conn === c) {
        conn = null;
        if (started) banner('Your friend disconnected. They can rejoin with the same link.', 'warn');
      }
    });
  });

  controller = {
    send(action) {
      if (!game) return;
      const err = game.apply(0, action);
      if (err) flashError(err);
      broadcast();
    },
    leave() { peer.destroy(); },
  };
}

function startGuest(code) {
  if (!needPeer()) return;
  lobbyError('');
  const myName = playerName();
  const peer = new window.Peer(PEER_OPTIONS);
  let conn = null;
  let gotView = false;
  $('join-btn').disabled = true;
  $('join-btn').textContent = 'Connecting…';

  const connect = () => {
    conn = peer.connect(PEER_PREFIX + code, { reliable: true });
    conn.on('open', () => conn.send({ type: 'hello', name: myName }));
    conn.on('data', (msg) => {
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'view') {
        if (!gotView) {
          gotView = true;
          $('mode-label').textContent = `Online vs ${msg.view.names[0]}`;
          showScreen('game');
        }
        banner('');
        render(msg.view);
      } else if (msg.type === 'error') flashError(msg.error);
      else if (msg.type === 'full') lobbyError('That game already has two players.');
    });
    conn.on('close', () => {
      if (gotView) banner('Lost connection to the game. <button class="btn small" onclick="location.reload()">Reconnect</button>', 'warn');
    });
  };

  peer.on('open', connect);
  peer.on('error', (err) => {
    $('join-btn').disabled = false;
    $('join-btn').textContent = 'Join game';
    if (err.type === 'peer-unavailable') {
      const msg = "Couldn't find that game. Your friend may have closed it.";
      if (gotView) banner(`${msg} <button class="btn small" onclick="location.reload()">Retry</button>`, 'warn');
      else lobbyError(msg);
    } else if (gotView) banner(`Connection problem: ${esc(err.type)}`, 'warn');
    else lobbyError(`Couldn't connect (${err.type}). Try again.`);
  });

  controller = {
    send(action) {
      if (conn && conn.open) conn.send({ type: 'action', action });
      else flashError('Not connected');
    },
    leave() { peer.destroy(); },
  };
}

/* ---------------- Wiring ---------------- */

$('name-input').value = localStorage.getItem('cribName') || '';
$('bot-btn').onclick = startBotGame;
$('host-btn').onclick = startHost;
$('cancel-btn').onclick = leaveGame;
$('leave-btn').onclick = () => {
  if (confirmLeave()) leaveGame();
};
$('copy-btn').onclick = async () => {
  const input = $('invite-link');
  try {
    await navigator.clipboard.writeText(input.value);
  } catch {
    input.select();
    document.execCommand('copy');
  }
  $('copy-btn').textContent = 'Copied!';
  setTimeout(() => { $('copy-btn').textContent = 'Copy'; }, 1500);
};
$('join-btn').onclick = () => startGuest(joinCode);

function confirmLeave() {
  return !view || view.phase === 'gameover' || window.confirm('Leave this game?');
}

if (joinCode) {
  $('join-box').classList.remove('hidden');
  $('menu-box').classList.add('hidden');
}

