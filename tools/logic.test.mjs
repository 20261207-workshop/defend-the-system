import test from 'node:test';
import assert from 'node:assert/strict';
import { CANVAS, RULES } from '../js/config.js';
import { createRuleState, stepRules } from '../js/rules.js';
import { seededRandom, createGame, resetGame, startGame, unlockNextCard, finishGame, update, on } from '../js/state.js';
import { CARDS, cardById } from '../js/content.js';
import { createEffects } from '../js/effects.js';
import { MESSAGES, t, loc, setLang, getLang } from '../js/i18n.js';
import { STORAGE_KEY, freshProgress, loadProgress, saveProgress, recordCards, recordResult } from '../js/progress.js';

const memoryStorage = (initial = {}) => {
  const data = { ...initial };
  return { getItem: (k) => data[k] ?? null, setItem: (k, v) => { data[k] = String(v); }, data };
};

test('seeded random is deterministic and rejects invalid seeds', () => {
  const seq = (seed) => { const rng = seededRandom(seed); return Array.from({ length: 5 }, () => rng()); };
  assert.deepEqual(seq(7), seq(7));
  assert.notDeepEqual(seq(7), seq(8));
  assert.throws(() => createGame({ seed: -1 }), RangeError);
  assert.throws(() => createGame({ seed: 1.5 }), RangeError);
  assert.throws(() => createGame({ seed: 4294967296 }), RangeError);
});

test('game lifecycle transitions ready -> playing -> over and reset keeps listeners', () => {
  const game = createGame({ seed: 12 });
  const seen = [];
  on(game, 'reset', () => seen.push('reset'));
  on(game, 'start', () => seen.push('start'));
  on(game, 'gameOver', (e) => seen.push(`over:${e.reason}:${e.score}`));

  assert.equal(game.status, 'ready');
  assert.equal(finishGame(game), false);
  update(game, 0.5);
  assert.equal(game.time, 0);

  assert.equal(startGame(game), true);
  assert.equal(startGame(game), false);
  assert.equal(game.status, 'playing');
  game.score = 120;
  assert.equal(finishGame(game, 'completed'), true);
  assert.equal(finishGame(game), false);
  assert.equal(game.status, 'over');
  update(game, 0.5);
  assert.equal(game.time, 0);

  resetGame(game, { seed: 99 });
  assert.equal(game.status, 'ready');
  assert.equal(game.seed, 99);
  assert.equal(game.score, 0);
  assert.deepEqual(game.cards, []);
  assert.deepEqual(seen, ['start', 'over:completed:120', 'reset']);
});

test('one large update matches many small fixed steps and rejects invalid dt', () => {
  const a = createGame({ seed: 21 }), b = createGame({ seed: 21 });
  startGame(a); startGame(b);
  update(a, 1.5);
  for (let i = 0; i < 90; i++) update(b, 1 / 60);
  assert.ok(Math.abs(a.time - b.time) < 1e-9);
  assert.ok(CANVAS.width > 0 && CANVAS.height > 0 && RULES.maxStep > 0);
  assert.deepEqual(stepRules(createRuleState(), 1 / 60), {});
  assert.throws(() => update(a, -1), RangeError);
  assert.throws(() => update(a, NaN), RangeError);
});

test('unlockNextCard unlocks cards in order and stops when exhausted', () => {
  const game = createGame({ seed: 5 });
  const unlocked = [];
  on(game, 'cardUnlocked', ({ card }) => unlocked.push(card.id));
  startGame(game);
  for (const expected of CARDS) {
    const card = unlockNextCard(game);
    assert.equal(card.id, expected.id);
  }
  assert.equal(unlockNextCard(game), null);
  assert.deepEqual(game.cards, CARDS.map((c) => c.id));
  assert.deepEqual(unlocked, CARDS.map((c) => c.id));
});

test('reduced motion and reset clear active effects', () => {
  const game = createGame({ seed: 42 }), ui = { reduced: false };
  const fx = createEffects(game, ui);
  fx.items.push({ life: 0.5 }, { life: 0.01 });
  fx.update(0.05);
  assert.equal(fx.items.length, 1);
  ui.reduced = true;
  fx.update(1 / 60);
  assert.deepEqual(fx.items, []);
  ui.reduced = false;
  fx.items.push({ life: 1 });
  resetGame(game);
  assert.deepEqual(fx.items, []);
});

test('progress loading reports missing, corrupt and invalid storage explicitly', () => {
  assert.equal(loadProgress(null).warning, 'storageUnavailable');
  assert.deepEqual(loadProgress(memoryStorage()), { data: freshProgress(), warning: null });
  assert.equal(loadProgress(memoryStorage({ [STORAGE_KEY]: '{oops' })).warning, 'storageInvalid');
  assert.equal(loadProgress(memoryStorage({ [STORAGE_KEY]: 'null' })).warning, 'storageInvalid');
  const unknownCard = { ...freshProgress(), cards: ['not-a-card'] };
  assert.equal(loadProgress(memoryStorage({ [STORAGE_KEY]: JSON.stringify(unknownCard) })).warning, 'storageInvalid');
  const denied = { getItem() { throw new Error('SecurityError'); } };
  assert.equal(loadProgress(denied).warning, 'storageUnavailable');
});

test('progress saves, reloads and records results without losing collected cards', () => {
  const storage = memoryStorage();
  const progress = freshProgress();
  assert.deepEqual(recordCards(progress, [CARDS[0].id]), [CARDS[0].id]);
  assert.equal(progress.plays, 0);
  assert.deepEqual(recordResult(progress, { score: 250, cards: [CARDS[0].id] }), { newBest: true, newCards: [] });
  assert.deepEqual(recordResult(progress, { score: 100, cards: [] }), { newBest: false, newCards: [] });
  assert.equal(progress.best, 250);
  assert.equal(progress.plays, 2);
  assert.deepEqual(progress.cards, [CARDS[0].id]);
  assert.equal(saveProgress(storage, progress), null);
  assert.deepEqual(loadProgress(storage), { data: progress, warning: null });
  assert.equal(saveProgress({ setItem() { throw new Error('QuotaExceeded'); } }, progress), 'saveFailed');
  assert.equal(saveProgress(null, progress), 'saveFailed');
});

test('Japanese and English messages have the same keys and placeholders', () => {
  const placeholders = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join();
  assert.deepEqual(Object.keys(MESSAGES.en).sort(), Object.keys(MESSAGES.ja).sort());
  for (const [key, text] of Object.entries(MESSAGES.ja)) {
    assert.ok(text.trim() && MESSAGES.en[key].trim(), `${key} must not be empty`);
    assert.equal(placeholders(text), placeholders(MESSAGES.en[key]), `${key} placeholders differ`);
  }
  assert.equal(getLang(), 'ja');
  assert.equal(loc(CARDS[0].title), CARDS[0].title.ja);
  assert.throws(() => setLang('fr'));
  setLang('en');
  assert.equal(t('resultSummary', { score: 42 }), 'Score 42');
  assert.equal(loc(CARDS[0].title), CARDS[0].title.en);
  setLang('ja');
  assert.equal(t('missing-key'), 'missing-key');
});

test('learning cards are bilingual with unique ids', () => {
  assert.ok(CARDS.length > 0);
  assert.equal(new Set(CARDS.map((c) => c.id)).size, CARDS.length);
  assert.equal(cardById(CARDS[0].id), CARDS[0]);
  assert.equal(cardById('unknown'), null);
  for (const card of CARDS) {
    for (const field of ['title', 'body']) {
      assert.ok(card[field]?.ja?.trim() && card[field]?.en?.trim(), `${card.id}.${field} needs ja and en`);
    }
  }
});
