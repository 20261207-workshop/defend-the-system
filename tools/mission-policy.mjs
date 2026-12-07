import { DEFENSES } from '../js/config.js';
import { placeDefense, upgradeDefense, resolveHold, revokeKeys } from '../js/state.js';

export function expertPolicy(game) {
  const ids = ['pushProtection', 'secretScanning', 'codeql', 'rulesets', 'autofix'];
  if (game.time >= 28) ids.push('dependencyReview', 'dependabot', 'leastPrivilege', 'pinActions');
  if (game.time >= 54) ids.push('attestations', 'verification', 'oidc', 'environments');
  for (const id of ids) placeDefense(game, id, DEFENSES.find((entry) => entry.id === id).stage);
  if (game.time >= 55) upgradeDefense(game, 'codeql');
  revokeKeys(game);
  for (const packet of game.packets) {
    if (!packet.done && packet.hold) resolveHold(game, packet.id, packet.kind === 'safe' ? 'approve' : 'repair');
  }
}
