import assert from 'node:assert/strict';
import { createGame, startGame, update, unlockNextCard, finishGame, on } from '../js/state.js';
import { CARDS } from '../js/content.js';

const RUNS = Number(process.argv[2]) || 4;

function run(seed) {
  const game = createGame({ seed });
  let gameOverEvents = 0;
  on(game, 'gameOver', () => { gameOverEvents++; });
  startGame(game);
  const rolls = [];
  for (let i = 0; i < CARDS.length; i++) {
    update(game, 0.25);
    rolls.push(Math.floor(game.random() * 1000));
    unlockNextCard(game);
    game.score += 100;
  }
  finishGame(game, 'completed');
  return { seed, status: game.status, time: Number(game.time.toFixed(4)), score: game.score, cards: game.cards.length, gameOverEvents, rolls: rolls.join(',') };
}

const seeds = Array.from({ length: RUNS }, (_, i) => 1000 + i * 7919);
const results = seeds.map(run);
console.table(results);

assert.deepEqual(run(seeds[0]), results[0], 'same seed must reproduce the same run');
assert.ok(results.every((r) => r.status === 'over' && r.gameOverEvents === 1), 'every run must finish cleanly');
assert.ok(results.every((r) => r.cards === CARDS.length), `every run must unlock all ${CARDS.length} cards`);
console.log(`OK: deterministic across ${RUNS} seeded runs; unlocked ${CARDS.length}/${CARDS.length} cards.`);
