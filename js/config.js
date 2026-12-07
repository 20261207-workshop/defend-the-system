export const CANVAS = { width: 900, height: 360 };
export const RULES = {
  maxStep: 1 / 60, duration: 100, interval: 2.8, firstSpawn: 7,
  stageTime: 0.85, holdTime: 12, health: 100, budget: 100, target: 14,
  threatDamage: 12, riskDamage: 1,
  shipReward: 5, blockReward: 3, repairCost: 4, revokeCost: 4, debtCost: 8,
};
export const STORAGE_KEY = 'defend-the-system-v1';
export const STAGES = ['terminal', 'push', 'branch', 'pr', 'merge', 'main', 'build', 'artifact', 'verify', 'staging', 'deploy'];
export const DEFENSES = [
  { id: 'pushProtection', stage: 1, cost: 12, card: 'credentials' },
  { id: 'secretScanning', stage: 2, cost: 10, card: 'revocation' },
  { id: 'codeql', stage: 3, cost: 14, card: 'checks' },
  { id: 'autofix', stage: 3, cost: 10, card: 'repair' },
  { id: 'rulesets', stage: 4, cost: 18, card: 'enforcement' },
  { id: 'dependencyReview', stage: 3, cost: 12, card: 'dependencies' },
  { id: 'dependabot', stage: 5, cost: 16, card: 'debt' },
  { id: 'leastPrivilege', stage: 6, cost: 12, card: 'buildSecurity' },
  { id: 'pinActions', stage: 6, cost: 12, card: 'buildSecurity' },
  { id: 'attestations', stage: 7, cost: 14, card: 'provenance' },
  { id: 'verification', stage: 8, cost: 14, card: 'verification' },
  { id: 'oidc', stage: 9, cost: 12, card: 'identity' },
  { id: 'environments', stage: 10, cost: 12, card: 'approval' },
];
