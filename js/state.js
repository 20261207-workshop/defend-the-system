import { RULES } from './config.js';
import { CARDS } from './content.js';
import { createRuleState, stepRules } from './rules.js';
import { emit } from './events.js';
export { on, emit } from './events.js';

export function seededRandom(seed) {
  let value = seed >>> 0;
  return () => ((value = (Math.imul(value, 1664525) + 1013904223) >>> 0) / 4294967296);
}

export function createGame(options = {}) {
  return resetGame({ listeners: {} }, options);
}

export function resetGame(game, options = {}) {
  const seed = options.seed ?? game.seed ?? 42;
  if (!Number.isInteger(seed) || seed < 0 || seed > 4294967295) {
    throw new RangeError('seed must be an unsigned 32-bit integer');
  }
  Object.assign(game, {
    seed,
    random: seededRandom(seed),
    status: 'ready',
    time: 0,
    score: 0,
    cards: [],
    rules: createRuleState(),
  });
  emit(game, 'reset');
  return game;
}

export function startGame(game) {
  if (game.status !== 'ready') return false;
  game.status = 'playing';
  emit(game, 'start');
  return true;
}

export function unlockNextCard(game) {
  const card = CARDS.find((entry) => !game.cards.includes(entry.id)) || null;
  if (!card) return null;
  game.cards.push(card.id);
  emit(game, 'cardUnlocked', { card });
  return card;
}

export function finishGame(game, reason = 'completed') {
  if (game.status !== 'playing') return false;
  game.status = 'over';
  emit(game, 'gameOver', { reason, score: game.score, cards: [...game.cards] });
  return true;
}

export function update(game, dt) {
  if (!Number.isFinite(dt) || dt < 0) throw new RangeError('dt must be a non-negative number');
  let remaining = dt;
  while (remaining > 1e-9 && game.status === 'playing') {
    const step = Math.min(RULES.maxStep, remaining);
    game.time += step;
    game.rules = stepRules(game.rules, step);
    remaining -= step;
  }
}
