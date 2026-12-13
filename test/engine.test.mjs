import assert from 'node:assert/strict';
import { scoreHand, pegScore, Game, value } from '../js/engine.js';
import { chooseDiscard, choosePlay } from '../js/bot.js';

// card helper: c('5H')
const S = { S: 0, H: 1, D: 2, C: 3 };
const R = { A: 1, J: 11, Q: 12, K: 13 };
const c = (s) => { const su = s.slice(-1), r = s.slice(0, -1); return S[su] * 13 + (R[r] ?? Number(r)) - 1; };
const hs = (h, st, crib) => scoreHand(h.map(c), c(st), crib).total;

assert.equal(hs(['5H', '5D', '5C', 'JS'], '5S'), 29, '29 hand');
assert.equal(hs(['5H', '5D', '5C', 'JH'], '5S'), 28);
assert.equal(hs(['3H', '3D', '4C', '5S'], '6H'), 14, 'double run of 4 + pair + two 15s');
assert.equal(hs(['2H', '4H', '6H', '8H'], 'KS'), 4, 'flush');
assert.equal(hs(['2H', '4H', '6H', '8H'], 'KS', true), 0, 'crib needs 5-card flush');
assert.equal(hs(['2H', '4H', '6H', '8H'], 'KH', true), 5);
assert.equal(hs(['AH', '2D', '3C', '4S'], '5H'), 5 + 2, 'run of 5 + 15');
assert.equal(hs(['2H', '4D', '6C', '8S'], 'QH'), 0, 'nineteen');
assert.equal(hs(['10H', 'JD', 'QC', 'KS'], '5H'), 4 * 2 + 4, 'four 15s + run of 4');

const pv = (arr) => pegScore(arr.map(c)).reduce((a, i) => a + i.pts, 0);
assert.equal(pv(['5H', 'KS']), 2);
assert.equal(pv(['7H', '7S']), 2);
assert.equal(pv(['7H', '7S', '7D']), 6);
assert.equal(pv(['3H', '5S', '4D']), 3);
assert.equal(pv(['3H', '5S', '4D', '6C']), 4);
assert.equal(pv(['3H', '5S', '5D', '4C']), 0);
assert.equal(pv(['KH', 'QS', 'AD', '10C']), 2, '31');

// Simulate many full games between two bots to check the rules never get stuck.
for (let g = 0; g < 300; g++) {
  const game = new Game(['A', 'B']);
  let steps = 0;
  while (game.phase !== 'gameover') {
    if (++steps > 5000) throw new Error('stuck');
    if (game.phase === 'discard') {
      for (const p of [0, 1]) if (!game.discarded[p]) assert.equal(game.apply(p, { type: 'discard', cards: chooseDiscard(game.hands[p], game.dealer === p) }), null);
    } else if (game.phase === 'play') {
      const p = game.turn;
      assert.ok(game.canPlay(p), 'turn player must be able to play');
      const card = choosePlay(game.hands[p], game.seq, game.count);
      assert.equal(game.apply(p, { type: 'play', card }), null);
      assert.ok(game.count <= 31);
    } else if (game.phase === 'show') {
      game.apply(0, { type: 'next' });
      game.apply(1, { type: 'next' });
    }
  }
  assert.ok(game.scores.includes(121));
}
console.log('all tests passed');
