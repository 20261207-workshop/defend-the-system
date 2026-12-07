import assert from 'node:assert/strict';
import { createGame, startGame, update, placeDefense, resolveHold } from '../js/state.js';
import { CARDS } from '../js/content.js';
import { expertPolicy } from './mission-policy.mjs';

function play(seed, policy) {
  const game = createGame({ seed });
  startGame(game);
  while (game.status === 'playing') { policy(game); update(game, 1 / 60); }
  return game;
}
const snapshot = ({ random, listeners, ...game }) => game;
for (const seed of [1, 7, 42, 20261207, 4294967295]) {
  const a = play(seed, expertPolicy), b = play(seed, expertPolicy);
  assert.deepEqual(snapshot(a), snapshot(b), 'same seed and actions must reproduce');
  assert.equal(a.won, true);
  assert.ok(a.time >= 60 && a.time <= 120);
  assert.ok(a.shipped >= 14 && a.health > 0 && a.keys.length === 0 && a.debt.length === 0);
  assert.deepEqual([...a.cards].sort(), CARDS.map((card) => card.id).sort());
  assert.ok(a.timeline.some((entry) => entry.event === 'recheck'));
  console.log(`seed ${seed}: ${Math.round(a.time)}s, shipped ${a.shipped}, stopped ${a.blocked}, health ${a.health}, score ${a.score}, cards ${a.cards.length}/${CARDS.length}`);
}
const idle = play(42, () => {});
assert.equal(idle.won, false);
assert.equal(idle.reason, 'healthLost');
const blanket = play(42, (game) => {
  placeDefense(game, 'environments', 10);
  for (const packet of game.packets) if (packet.hold && !packet.done) resolveHold(game, packet.id, 'return');
});
assert.equal(blanket.won, false);
assert.equal(blanket.reason, 'targetLost');
assert.equal(blanket.shipped, 0);
console.log(`no defense: ${idle.reason} at ${Math.round(idle.time)}s; block everything: ${blanket.reason} at ${Math.round(blanket.time)}s`);
