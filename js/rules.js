import { RULES } from './config.js';
export const createRuleState = () => ({});
export const stepRules = (state) => ({ ...state });
export const isSafe = (packet) => packet.kind === 'safe';
export const upgradeCost = (defense) => Math.ceil(defense.cost * 0.6);
export const sellValue = (defense, level) => Math.floor((defense.cost + (level - 1) * upgradeCost(defense)) * 0.6);
export const canWin = (game) => game.shipped >= RULES.target && game.health > 0 && !game.keys.length && !game.debt.length;
export const finalScore = (game, won) => Math.max(0, game.shipped * 100 + game.blocked * 70 + game.health * 5 - game.issues * 80 + (won ? 500 : 0));
export function createSchedule(random) {
  const waves = [
    ['secret', 'leaked', 'code', 'direct'],
    ['dependency', 'legacy', 'permissions', 'action'],
    ['tamper', 'token', 'unreviewed', 'code'],
  ];
  return waves.flatMap((threats, wave) => {
    const entries = ['safe', threats[0], 'safe', threats[1], 'safe', threats[2], 'safe', threats[3], 'safe', 'safe'];
    // The first safe shipment teaches the path before the first threat arrives.
    if (random() > 0.5) [entries[3], entries[5]] = [entries[5], entries[3]];
    return entries.map((kind, index) => ({
      kind, wave: wave + 1, tier: wave === 2 && kind === 'code' ? 2 : 1,
      at: RULES.firstSpawn + (wave * 10 + index) * RULES.interval,
    }));
  });
}
