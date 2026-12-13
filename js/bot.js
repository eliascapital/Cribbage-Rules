// The computer opponent.
import { scoreHand, pegScore, value, rank } from './engine.js';

// Rough value of two cards thrown into a crib (before the starter).
function cribGuess(a, b) {
  let pts = 0;
  if (value(a) + value(b) === 15) pts += 2;
  if (rank(a) === rank(b)) pts += 2;
  if (rank(a) === 5) pts += 1.5;
  if (rank(b) === 5) pts += 1.5;
  if (Math.abs(rank(a) - rank(b)) === 1) pts += 1;
  return pts + 3.5; // an average crib scores a little under 5
}

// Pick the two cards to throw from a 6-card hand.
export function chooseDiscard(hand, isDealer) {
  const unseen = [];
  for (let c = 0; c < 52; c++) if (!hand.includes(c)) unseen.push(c);
  let best = null;
  for (let i = 0; i < 6; i++) {
    for (let j = i + 1; j < 6; j++) {
      const keep = hand.filter((_, k) => k !== i && k !== j);
      let total = 0;
      for (const s of unseen) total += scoreHand(keep, s).total;
      const exp = total / unseen.length;
      const crib = cribGuess(hand[i], hand[j]);
      const score = exp + (isDealer ? crib : -crib);
      if (!best || score > best.score) best = { score, cards: [hand[i], hand[j]] };
    }
  }
  return best.cards;
}

// Pick a card to play during pegging.
export function choosePlay(hand, seq, count) {
  const options = hand.filter((c) => count + value(c) <= 31);
  let best = null;
  for (const c of options) {
    const newSeq = [...seq, c];
    const newCount = count + value(c);
    let score = pegScore(newSeq).reduce((a, it) => a + it.pts, 0) * 10;
    // Avoid handing the opponent an easy 15 or 31.
    if (newCount === 5 || newCount === 21) score -= 6;
    if (newCount < 15 && newCount + 10 === 15) score -= 6;
    // Leading: a 5 is a bad lead, a low card under 5 is a good one.
    if (seq.length === 0) {
      if (rank(c) === 5) score -= 8;
      if (value(c) < 5) score += 2;
    }
    // Playing a card adjacent to the last one invites a run.
    if (seq.length && Math.abs(rank(c) - rank(seq[seq.length - 1])) === 1) score -= 2;
    // Prefer to hold on to low cards for later "go" points.
    score += value(c) * 0.3;
    // A little randomness so the bot is not fully predictable.
    score += Math.random() * 0.5;
    if (!best || score > best.score) best = { score, card: c };
  }
  return best ? best.card : null;
}
