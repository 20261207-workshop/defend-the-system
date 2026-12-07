import { RULES, DEFENSES } from './config.js';
import { CARDS, cardById } from './content.js';
import { createSchedule, isSafe, canWin, finalScore, upgradeCost, sellValue } from './rules.js';
import { emit } from './events.js';
export { on, emit } from './events.js';

export function seededRandom(seed) {
  let value = seed >>> 0;
  return () => ((value = (Math.imul(value, 1664525) + 1013904223) >>> 0) / 4294967296);
}
export function createGame(options = {}) { return resetGame({ listeners: {} }, options); }
export function resetGame(game, options = {}) {
  const seed = options.seed ?? game.seed ?? 42;
  if (!Number.isInteger(seed) || seed < 0 || seed > 4294967295) throw new RangeError('seed must be an unsigned 32-bit integer');
  const random = seededRandom(seed);
  Object.assign(game, {
    seed, random, status: 'ready', time: 0, score: 0, cards: [], rules: {},
    health: RULES.health, budget: RULES.budget, shipped: 0, blocked: 0, issues: 0,
    schedule: createSchedule(random), spawned: 0, packets: [], defenses: {},
    keys: [], debt: [], timeline: [], won: false, reason: null, riskClock: 0,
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
function learn(game, id) {
  if (game.cards.includes(id)) return;
  const card = cardById(id);
  game.cards.push(id);
  emit(game, 'cardUnlocked', { card });
}
export function unlockNextCard(game) {
  const card = CARDS.find((entry) => !game.cards.includes(entry.id)) ?? null;
  if (card) learn(game, card.id);
  return card;
}
function log(game, event, packet = null, detail = '') {
  const entry = { at: Math.floor(game.time), event, id: packet?.id ?? 0, kind: packet?.kind ?? 'safe', detail };
  game.timeline.push(entry);
  emit(game, 'notice', entry);
}
const active = (game) => game.status === 'playing';
const owns = (game, id, packet = null) => (game.defenses[id] ?? 0) >= (packet?.tier ?? 1);
export function placeDefense(game, id, stage) {
  const defense = DEFENSES.find((item) => item.id === id);
  if (!active(game) || !defense || defense.stage !== stage || game.defenses[id] || game.budget < defense.cost) return false;
  game.budget -= defense.cost;
  game.defenses[id] = 1;
  learn(game, defense.card);
  log(game, 'placed', null, id);
  return true;
}
export function upgradeDefense(game, id) {
  const defense = DEFENSES.find((item) => item.id === id);
  if (!active(game) || !defense || game.defenses[id] !== 1 || game.budget < upgradeCost(defense)) return false;
  game.budget -= upgradeCost(defense);
  game.defenses[id] = 2;
  log(game, 'upgraded', null, id);
  return true;
}
export function sellDefense(game, id) {
  const defense = DEFENSES.find((item) => item.id === id);
  if (!active(game) || !defense || !game.defenses[id]) return false;
  game.budget += sellValue(defense, game.defenses[id]);
  delete game.defenses[id];
  log(game, 'sold', null, id);
  return true;
}
function block(game, packet, reason = 'blocked') {
  packet.done = true;
  if (!isSafe(packet) && !packet.resolvedThreat) {
    game.blocked++; game.budget += RULES.blockReward; packet.resolvedThreat = true;
  }
  log(game, reason, packet);
}
function hold(game, packet, reason) {
  packet.hold = { reason, since: game.time };
  log(game, 'held', packet, reason);
}
function repair(game, packet) {
  const previous = packet.kind;
  packet.kind = 'safe';
  packet.tier = 1;
  packet.stage = 2;
  packet.clock = 0;
  packet.hold = null;
  packet.detected = false;
  packet.built = false;
  packet.attested = false;
  packet.verified = false;
  packet.approved = false;
  game.debt = game.debt.filter((id) => id !== packet.id);
  if (previous !== 'safe' && !packet.resolvedThreat) {
    game.blocked++; game.budget += RULES.blockReward; packet.resolvedThreat = true;
  }
  log(game, 'recheck', packet, previous);
  learn(game, 'repair');
}
export function resolveHold(game, id, action) {
  const packet = game.packets.find((item) => item.id === id && !item.done && item.hold);
  if (!active(game) || !packet) return false;
  if (action === 'return') { block(game, packet, 'returned'); return true; }
  if (action === 'repair') {
    if (isSafe(packet) || ['leaked', 'secret'].includes(packet.kind)) return false;
    const cost = packet.kind === 'code' && owns(game, 'autofix') ? 0 : RULES.repairCost;
    if (game.budget < cost) return false;
    game.budget -= cost;
    repair(game, packet);
    return true;
  }
  if (action === 'approve') {
    packet.hold = null;
    packet.approved = true;
    log(game, 'approved', packet);
    return true;
  }
  return false;
}
export function revokeKeys(game) {
  if (!active(game) || !game.keys.length || game.budget < RULES.revokeCost) return false;
  game.budget -= RULES.revokeCost;
  const keys = [...game.keys];
  game.keys = [];
  for (const packet of game.packets) {
    if (!packet.done && keys.includes(packet.id) && ['leaked', 'secret'].includes(packet.kind)) repair(game, packet);
  }
  learn(game, 'revocation');
  log(game, 'revoked');
  return true;
}
export function fixDebt(game) {
  if (!active(game) || !game.debt.length || game.budget < RULES.debtCost) return false;
  game.budget -= RULES.debtCost;
  const debt = [...game.debt];
  for (const packet of game.packets) {
    if (debt.includes(packet.id)) {
      packet.done = false;
      repair(game, packet);
    }
  }
  game.debt = [];
  learn(game, 'debt');
  log(game, 'debtFixed');
  return true;
}
function leak(game, packet) {
  if (!game.keys.includes(packet.id)) {
    game.keys.push(packet.id);
    log(game, 'keyFound', packet);
  }
}
function stageCheck(game, packet) {
  const kind = packet.kind;
  if (packet.stage === 1 && kind === 'secret' && owns(game, 'pushProtection', packet)) { block(game, packet); return; }
  if (packet.stage === 2 && ['secret', 'leaked'].includes(kind) && owns(game, 'secretScanning', packet)) {
    packet.detected = true;
    leak(game, packet);
    learn(game, 'revocation');
  }
  if (packet.stage === 3) {
    if ((kind === 'code' && owns(game, 'codeql', packet)) || (kind === 'dependency' && owns(game, 'dependencyReview', packet))) {
      packet.detected = true;
      log(game, 'detected', packet);
      learn(game, kind === 'code' ? 'checks' : 'dependencies');
    }
    if (isSafe(packet)) log(game, 'checked', packet);
  }
  if (packet.stage === 4 && owns(game, 'rulesets') && (packet.detected || kind === 'direct')) {
    hold(game, packet, kind); learn(game, 'enforcement'); return;
  }
  if (packet.stage === 5 && kind === 'legacy') {
    if (!game.debt.includes(packet.id)) game.debt.push(packet.id);
    learn(game, 'debt');
    if (owns(game, 'dependabot')) { repair(game, packet); return; }
    log(game, 'debtFound', packet);
  }
  if (packet.stage === 6) {
    if ((kind === 'permissions' && owns(game, 'leastPrivilege')) || (kind === 'action' && owns(game, 'pinActions'))) {
      block(game, packet); learn(game, 'buildSecurity'); return;
    }
    packet.built = true;
    log(game, 'built', packet);
  }
  if (packet.stage === 7 && owns(game, 'attestations')) {
    packet.attested = packet.built;
    log(game, 'attested', packet);
  }
  if (packet.stage === 8 && owns(game, 'verification')) {
    if (!packet.attested || kind === 'tamper') {
      hold(game, packet, kind === 'tamper' ? 'tamper' : 'noProof'); learn(game, 'verification'); return;
    }
    packet.verified = true;
    log(game, 'verified', packet);
  }
  if (packet.stage === 9 && kind === 'token' && owns(game, 'oidc')) {
    block(game, packet); learn(game, 'identity'); return;
  }
  if (packet.stage === 10 && owns(game, 'environments') && !packet.approved) {
    hold(game, packet, 'approval'); learn(game, 'approval');
  }
}
function ship(game, packet) {
  packet.done = true;
  if (isSafe(packet)) {
    game.shipped++;
    game.budget += RULES.shipReward;
    game.score += 100;
    log(game, 'shipped', packet);
  } else {
    game.health = Math.max(0, game.health - RULES.threatDamage);
    game.issues++;
    if (['secret', 'leaked'].includes(packet.kind)) leak(game, packet);
    if (['dependency', 'legacy'].includes(packet.kind) && !game.debt.includes(packet.id)) game.debt.push(packet.id);
    log(game, 'escaped', packet);
  }
}
export function finishGame(game, reason = 'completed') {
  if (!active(game)) return false;
  game.won = reason === 'completed' && canWin(game);
  game.reason = reason === 'completed' && !game.won ? 'unresolved' : reason;
  game.score = finalScore(game, game.won);
  game.status = 'over';
  emit(game, 'gameOver', {
    reason: game.reason, won: game.won, score: game.score, cards: [...game.cards],
    shipped: game.shipped, blocked: game.blocked, issues: game.issues,
    keys: game.keys.length, debt: game.debt.length, timeline: [...game.timeline],
  });
  return true;
}
function step(game, dt) {
  game.time += dt;
  while (game.spawned < game.schedule.length && game.schedule[game.spawned].at <= game.time + 1e-9) {
    const entry = game.schedule[game.spawned++];
    const packet = { ...entry, id: game.spawned, stage: 0, clock: 0, hold: null, done: false, detected: false, built: false, attested: false, verified: false, approved: false };
    game.packets.push(packet);
    log(game, 'spawned', packet);
  }
  for (const packet of game.packets) {
    if (packet.done) continue;
    if (packet.hold) {
      if (game.time - packet.hold.since >= RULES.holdTime) block(game, packet, 'timedOut');
      continue;
    }
    packet.clock += dt;
    if (packet.clock + 1e-9 >= RULES.stageTime) {
      packet.clock -= RULES.stageTime;
      packet.stage++;
      if (packet.stage > 10) ship(game, packet);
      else stageCheck(game, packet);
    }
  }
  game.riskClock += dt;
  if (game.riskClock >= 8) {
    game.riskClock -= 8;
    if (game.keys.length || game.debt.length) {
      game.health = Math.max(0, game.health - RULES.riskDamage * (game.keys.length + game.debt.length));
      game.issues++;
      log(game, 'riskDamage');
    }
  }
  if (game.health <= 0) { finishGame(game, 'healthLost'); return; }
  const opportunities = game.schedule.length - game.spawned + game.packets.filter((packet) => !packet.done).length;
  if (game.shipped + opportunities < RULES.target) { finishGame(game, 'targetLost'); return; }
  if (game.time >= RULES.duration - 1e-9) {
    for (const packet of game.packets) if (!packet.done) block(game, packet, 'timedOut');
    finishGame(game, game.shipped < RULES.target ? 'targetLost' : 'completed');
  }
}
export function update(game, dt) {
  if (!Number.isFinite(dt) || dt < 0) throw new RangeError('dt must be a non-negative number');
  let remaining = dt;
  while (remaining > 1e-9 && active(game)) {
    const size = Math.min(RULES.maxStep, remaining);
    step(game, size);
    remaining -= size;
  }
}
