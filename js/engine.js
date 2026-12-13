// Cribbage-Rules! game engine: cards, scoring and the rules of a two-player game.
// Cards are integers 0..51: rank = n % 13 + 1 (1 = Ace ... 13 = King), suit = floor(n / 13).

export const SUIT_SYMBOLS = ['♠', '♥', '♦', '♣'];
export const RANK_NAMES = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
export const WIN_SCORE = 121;

export const rank = (c) => (c % 13) + 1;
export const suit = (c) => Math.floor(c / 13);
export const value = (c) => Math.min(rank(c), 10);
export const cardName = (c) => RANK_NAMES[rank(c)] + SUIT_SYMBOLS[suit(c)];

export function shuffledDeck(rng = Math.random) {
  const d = Array.from({ length: 52 }, (_, i) => i);
  for (let i = d.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [d[i], d[j]] = [d[j], d[i]];
  }
  return d;
}

function popcount(m) {
  let n = 0;
  while (m) { n += m & 1; m >>= 1; }
  return n;
}

function isRun(ranks) {
  const s = [...ranks].sort((a, b) => a - b);
  for (let i = 1; i < s.length; i++) if (s[i] !== s[i - 1] + 1) return false;
  return true;
}

// Score a 4-card hand plus the starter. Returns { total, items: [{ label, pts, cards }] }.
export function scoreHand(hand, starter, isCrib = false) {
  const all = starter == null ? [...hand] : [...hand, starter];
  const n = all.length;
  const items = [];
  const pick = (mask) => all.filter((_, i) => mask & (1 << i));

  // Fifteens
  for (let m = 1; m < 1 << n; m++) {
    const cs = pick(m);
    if (cs.length >= 2 && cs.reduce((a, c) => a + value(c), 0) === 15) items.push({ label: 'Fifteen', pts: 2, cards: cs });
  }
  // Pairs
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++)
      if (rank(all[i]) === rank(all[j])) items.push({ label: 'Pair', pts: 2, cards: [all[i], all[j]] });
  // Runs (longest only, counted once per combination)
  for (let len = n; len >= 3; len--) {
    let found = false;
    for (let m = 1; m < 1 << n; m++) {
      if (popcount(m) !== len) continue;
      const cs = pick(m);
      if (isRun(cs.map(rank))) {
        found = true;
        items.push({ label: `Run of ${len}`, pts: len, cards: cs.sort((a, b) => rank(a) - rank(b)) });
      }
    }
    if (found) break;
  }
  // Flush
  if (hand.length === 4 && hand.every((c) => suit(c) === suit(hand[0]))) {
    if (starter != null && suit(starter) === suit(hand[0])) items.push({ label: 'Flush', pts: 5, cards: all });
    else if (!isCrib) items.push({ label: 'Flush', pts: 4, cards: [...hand] });
  }
  // His nobs
  if (starter != null) {
    const nob = hand.find((c) => rank(c) === 11 && suit(c) === suit(starter));
    if (nob != null) items.push({ label: 'His nobs', pts: 1, cards: [nob] });
  }
  return { total: items.reduce((a, it) => a + it.pts, 0), items };
}

// Points for the card just played. `seq` is the current pegging sequence including that card.
export function pegScore(seq) {
  const items = [];
  const count = seq.reduce((a, c) => a + value(c), 0);
  if (count === 15) items.push({ label: 'Fifteen', pts: 2 });
  if (count === 31) items.push({ label: 'Thirty-one', pts: 2 });
  const last = rank(seq[seq.length - 1]);
  let k = 1;
  while (k < seq.length && rank(seq[seq.length - 1 - k]) === last) k++;
  if (k === 2) items.push({ label: 'Pair', pts: 2 });
  if (k === 3) items.push({ label: 'Three of a kind', pts: 6 });
  if (k === 4) items.push({ label: 'Four of a kind', pts: 12 });
  for (let len = seq.length; len >= 3; len--) {
    const ranks = seq.slice(-len).map(rank);
    if (new Set(ranks).size === len && isRun(ranks)) {
      items.push({ label: `Run of ${len}`, pts: len });
      break;
    }
  }
  return items;
}

const other = (p) => 1 - p;

export class Game {
  constructor(names = ['Player 1', 'Player 2'], rng = Math.random) {
    this.rng = rng;
    this.names = names;
    this.newGame();
  }

  newGame() {
    this.scores = [0, 0];
    this.prevScores = [0, 0];
    this.winner = null;
    this.log = [];
    this.handNo = 0;
    this.dealer = this.rng() < 0.5 ? 0 : 1;
    this.addLog(`${this.names[this.dealer]} wins the cut and deals first.`);
    this.deal();
  }

  addLog(msg) {
    this.log.push(msg);
    if (this.log.length > 60) this.log.shift();
  }

  // Add points; returns true if that wins the game.
  peg(p, pts, why) {
    if (this.phase === 'gameover' || pts <= 0) return false;
    this.prevScores[p] = this.scores[p];
    this.scores[p] = Math.min(WIN_SCORE, this.scores[p] + pts);
    this.addLog(`${this.names[p]} pegs ${pts} for ${why}.`);
    if (this.scores[p] >= WIN_SCORE) {
      this.winner = p;
      this.phase = 'gameover';
      this.addLog(`🏆 ${this.names[p]} wins the game!`);
      return true;
    }
    return false;
  }

  deal() {
    this.handNo++;
    this.deck = shuffledDeck(this.rng);
    this.hands = [this.deck.splice(0, 6), this.deck.splice(0, 6)];
    this.hands.forEach((h) => h.sort((a, b) => rank(a) - rank(b) || suit(a) - suit(b)));
    this.crib = [];
    this.kept = [null, null];
    this.discarded = [false, false];
    this.starter = null;
    this.seq = [];
    this.played = [];
    this.count = 0;
    this.lastPlayer = null;
    this.turn = null;
    this.show = null;
    this.ready = [false, false];
    this.lastEvent = null;
    this.phase = 'discard';
    this.addLog(`— Hand ${this.handNo}: ${this.names[this.dealer]} deals. Throw two cards to ${this.names[this.dealer]}'s crib.`);
  }

  canPlay(p) {
    return this.hands[p].some((c) => this.count + value(c) <= 31);
  }

  // Apply an action from player p. Returns an error string, or null on success.
  apply(p, action) {
    if (!action || typeof action.type !== 'string') return 'Bad action';
    if (action.type === 'rematch') {
      if (this.phase !== 'gameover') return 'Game is not over';
      this.newGame();
      return null;
    }
    if (this.phase === 'discard' && action.type === 'discard') return this.doDiscard(p, action.cards);
    if (this.phase === 'play' && action.type === 'play') return this.doPlay(p, action.card);
    if (this.phase === 'show' && action.type === 'next') return this.doNext(p);
    return 'Not allowed right now';
  }

  doDiscard(p, cards) {
    if (this.discarded[p]) return 'Already discarded';
    if (!Array.isArray(cards) || cards.length !== 2 || cards[0] === cards[1]) return 'Pick exactly two cards';
    if (!cards.every((c) => this.hands[p].includes(c))) return 'Those cards are not in your hand';
    this.hands[p] = this.hands[p].filter((c) => !cards.includes(c));
    this.crib.push(...cards);
    this.discarded[p] = true;
    this.addLog(`${this.names[p]} throws two cards to the crib.`);
    if (this.discarded[0] && this.discarded[1]) this.cut();
    return null;
  }

  cut() {
    this.kept = [[...this.hands[0]], [...this.hands[1]]];
    this.starter = this.deck.pop();
    this.addLog(`${this.names[other(this.dealer)]} cuts. Starter is ${cardName(this.starter)}.`);
    this.phase = 'play';
    this.turn = other(this.dealer);
    if (rank(this.starter) === 11 && this.peg(this.dealer, 2, 'his heels')) return;
  }

  doPlay(p, card) {
    if (this.turn !== p) return "It's not your turn";
    if (!this.hands[p].includes(card)) return 'That card is not in your hand';
    if (this.count + value(card) > 31) return 'That card would go over 31';
    this.hands[p] = this.hands[p].filter((c) => c !== card);
    this.seq.push(card);
    this.played.push({ c: card, p });
    this.count += value(card);
    this.lastPlayer = p;
    this.addLog(`${this.names[p]} plays ${cardName(card)} (${this.count}).`);
    const items = pegScore(this.seq);
    const pts = items.reduce((a, it) => a + it.pts, 0);
    this.lastEvent = { p, card, items, count: this.count };
    if (pts && this.peg(p, pts, items.map((i) => i.label.toLowerCase()).join(' + '))) return null;
    this.advance();
    return null;
  }

  resetCount() {
    this.seq = [];
    this.count = 0;
  }

  advance() {
    const p = this.lastPlayer;
    const o = other(p);
    if (this.hands[0].length === 0 && this.hands[1].length === 0) {
      if (this.count !== 31 && this.peg(p, 1, 'last card')) return;
      this.resetCount();
      this.startShow();
      return;
    }
    if (this.count === 31) {
      this.resetCount();
      this.turn = this.hands[o].length ? o : p;
      return;
    }
    if (this.canPlay(o)) {
      this.turn = o;
    } else if (this.canPlay(p)) {
      if (this.hands[o].length) this.addLog(`${this.names[o]} says "Go".`);
      this.turn = p;
    } else {
      if (this.hands[o].length) this.addLog(`${this.names[o]} says "Go".`);
      if (this.peg(p, 1, 'go')) return;
      this.resetCount();
      this.turn = this.hands[o].length ? o : p;
    }
  }

  startShow() {
    this.phase = 'show';
    const nd = other(this.dealer);
    const parts = [
      { p: nd, label: `${this.names[nd]}'s hand`, cards: this.kept[nd], crib: false },
      { p: this.dealer, label: `${this.names[this.dealer]}'s hand`, cards: this.kept[this.dealer], crib: false },
      { p: this.dealer, label: `${this.names[this.dealer]}'s crib`, cards: this.crib, crib: true },
    ];
    this.show = parts.map((part) => ({ ...part, score: scoreHand(part.cards, this.starter, part.crib), counted: false }));
    for (const part of this.show) {
      part.counted = true;
      if (part.score.total === 0) this.addLog(`${part.label}: nineteen (zero points).`);
      if (this.peg(part.p, part.score.total, part.label.replace(`${this.names[part.p]}'s `, ''))) return;
    }
  }

  doNext(p) {
    this.ready[p] = true;
    if (this.ready[0] && this.ready[1]) {
      this.dealer = other(this.dealer);
      this.deal();
    }
    return null;
  }

  // What player p is allowed to see.
  view(p) {
    const showing = this.phase === 'show' || (this.phase === 'gameover' && this.show);
    return {
      you: p,
      names: this.names,
      scores: this.scores,
      prevScores: this.prevScores,
      dealer: this.dealer,
      phase: this.phase,
      handNo: this.handNo,
      hand: this.hands[p],
      kept: this.kept[p],
      oppCards: this.hands[other(p)].length,
      cribCount: this.crib.length,
      starter: this.starter,
      seq: this.seq,
      played: this.played,
      count: this.count,
      turn: this.turn,
      discarded: this.discarded,
      ready: this.ready,
      canPlay: this.phase === 'play' && this.turn === p ? this.hands[p].filter((c) => this.count + value(c) <= 31) : [],
      show: showing ? this.show : null,
      winner: this.winner,
      lastEvent: this.lastEvent,
      log: this.log.slice(-40),
    };
  }
}
