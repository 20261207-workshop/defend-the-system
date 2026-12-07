import test from 'node:test';
import assert from 'node:assert/strict';
import { CANVAS, RULES } from '../js/config.js';
import { createRuleState, stepRules } from '../js/rules.js';
import { seededRandom, createGame, resetGame, startGame, unlockNextCard, finishGame, update, on, placeDefense, upgradeDefense, sellDefense, resolveHold, revokeKeys, fixDebt } from '../js/state.js';
import { finalScore } from '../js/rules.js';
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
  assert.deepEqual(seen, ['start', 'over:unresolved:500', 'reset']);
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

function scenario(kind, defenses = []) {
  const game = createGame({ seed: 42 });
  startGame(game);
  game.schedule = [{ kind, tier: 1, wave: 1, at: 0 }, ...Array.from({ length: 20 }, () => ({ kind: 'safe', tier: 1, wave: 1, at: 90 }))];
  for (const [id, stage] of defenses) assert.equal(placeDefense(game, id, stage), true);
  return game;
}
test('stage matching, budget, upgrade and sale are transactional', () => {
  const game = createGame();
  assert.equal(placeDefense(game, 'codeql', 3), false);
  startGame(game);
  assert.equal(placeDefense(game, 'codeql', 4), false);
  assert.equal(game.budget, 100);
  assert.equal(placeDefense(game, 'codeql', 3), true);
  assert.equal(placeDefense(game, 'codeql', 3), false);
  assert.equal(upgradeDefense(game, 'codeql'), true);
  assert.equal(upgradeDefense(game, 'codeql'), false);
  assert.equal(sellDefense(game, 'codeql'), true);
  assert.equal(game.defenses.codeql, undefined);
  assert.ok(game.budget < 100);
});
test('CodeQL detects without enforcing; Rulesets hold and repaired changes rebuild', () => {
  const alone = scenario('code', [['codeql', 3]]);
  update(alone, 10);
  assert.equal(alone.issues, 1);
  assert.equal(alone.shipped, 0);
  const enforced = scenario('code', [['codeql', 3], ['rulesets', 4], ['autofix', 3]]);
  update(enforced, 4);
  const packet = enforced.packets[0];
  assert.equal(packet.hold.reason, 'code');
  const budget = enforced.budget;
  assert.equal(resolveHold(enforced, packet.id, 'repair'), true);
  assert.equal(enforced.budget, budget + 3);
  assert.equal(packet.stage, 2);
  assert.equal(packet.built, false);
  assert.equal(packet.attested, false);
  update(enforced, 8);
  assert.equal(enforced.shipped, 1);
  const events = enforced.timeline.filter((entry) => entry.id === packet.id).map((entry) => entry.event);
  assert.ok(events.indexOf('recheck') < events.indexOf('checked') && events.indexOf('checked') < events.indexOf('built') && events.indexOf('built') < events.indexOf('shipped'));
});
test('push protection cannot revoke a leaked credential; scanning plus revocation clears risk', () => {
  const game = scenario('leaked', [['pushProtection', 1], ['secretScanning', 2]]);
  update(game, 2);
  assert.equal(game.keys.length, 1);
  assert.equal(game.packets[0].done, false);
  assert.equal(revokeKeys(game), true);
  assert.equal(game.keys.length, 0);
  update(game, 8);
  assert.equal(game.shipped, 1);
  assert.equal(game.issues, 0);
});
test('attestation alone does not stop substitution; verification holds it and approval can bypass', () => {
  const alone = scenario('tamper', [['attestations', 7]]);
  update(alone, 10);
  assert.equal(alone.issues, 1);
  const verified = scenario('tamper', [['attestations', 7], ['verification', 8]]);
  update(verified, 7);
  assert.equal(verified.packets[0].hold.reason, 'tamper');
  assert.equal(resolveHold(verified, 1, 'approve'), true);
  update(verified, 3);
  assert.equal(verified.issues, 1);
});
test('missing evidence holds safe shipments; return and timeout consume opportunities', () => {
  const game = scenario('safe', [['verification', 8]]);
  update(game, 7);
  assert.equal(game.packets[0].hold.reason, 'noProof');
  assert.equal(resolveHold(game, 1, 'repair'), false);
  update(game, 13);
  assert.equal(game.packets[0].done, true);
  assert.equal(game.shipped, 0);
  assert.ok(game.timeline.some((entry) => entry.event === 'timedOut'));
});
test('dependency review does not remove existing debt; updates replay checks', () => {
  const game = scenario('legacy', [['dependencyReview', 3]]);
  update(game, 5);
  assert.equal(game.debt.length, 1);
  assert.equal(fixDebt(game), true);
  assert.equal(game.debt.length, 0);
  assert.equal(game.packets[0].stage, 2);
  update(game, 8);
  assert.equal(game.shipped, 1);
});
test('updating debt after an unsafe shipment still requires a new check and build', () => {
  const game = scenario('legacy');
  update(game, 10);
  assert.equal(game.packets[0].done, true);
  assert.equal(game.timeline.filter((entry) => entry.event === 'escaped').length, 1);
  assert.equal(fixDebt(game), true);
  assert.equal(game.packets[0].done, false);
  assert.equal(game.packets[0].built, false);
  update(game, 8);
  assert.equal(game.shipped, 1);
  const recheck = game.timeline.findIndex((entry) => entry.event === 'recheck');
  assert.ok(game.timeline.slice(recheck).some((entry) => entry.event === 'built'));
});
test('a detected level-two threat requires an upgraded detector', () => {
  const game = scenario('code', [['codeql', 3], ['rulesets', 4]]);
  game.schedule[0].tier = 2;
  update(game, 4);
  assert.equal(game.packets[0].detected, false);
  assert.equal(game.packets[0].hold, null);
  const stronger = scenario('code', [['codeql', 3], ['rulesets', 4]]);
  stronger.schedule[0].tier = 2;
  upgradeDefense(stronger, 'codeql');
  update(stronger, 4);
  assert.equal(stronger.packets[0].hold.reason, 'code');
});
test('shipment goal cannot win with leaked keys or debt and score reflects incidents', () => {
  const game = createGame(); startGame(game);
  game.shipped = 14; game.keys = [1];
  finishGame(game);
  assert.equal(game.won, false);
  assert.equal(game.reason, 'unresolved');
  assert.equal(game.score, finalScore(game, false));
});
