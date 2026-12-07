import { createGame, resetGame, startGame, update, on, placeDefense, upgradeDefense, sellDefense, resolveHold, revokeKeys, fixDebt } from './state.js';
import { RULES, DEFENSES, STAGES } from './config.js';
import { upgradeCost, sellValue } from './rules.js';
import { createEffects } from './effects.js';
import { createRenderer } from './render.js';
import { createHud } from './hud.js';
import { createAudio } from './audio.js';
import { loadProgress, saveProgress, recordCards, recordResult } from './progress.js';
import { t, loc, getLang, setLang } from './i18n.js';

const STEP = 1 / 60;
let storage = null;
try { storage = window.localStorage; }
catch (error) { console.warn('Local storage unavailable:', error.message); }
const loaded = loadProgress(storage);
const progress = loaded.data;
setLang(progress.lang);

const urlSeed = Number(new URLSearchParams(location.search).get('seed'));
const newSeed = () => (Number.isInteger(urlSeed) && urlSeed > 0 && urlSeed <= 4294967295 ? urlSeed : crypto.getRandomValues(new Uint32Array(1))[0]);

const game = createGame({ seed: newSeed() });
const ui = {
  paused: false,
  menuOpen: false,
  dialog: null,
  lastResult: null,
  muted: progress.muted,
  reduced: progress.reduced || matchMedia('(prefers-reduced-motion: reduce)').matches,
  speed: 1,
};
const canvas = document.getElementById('board');
const fx = createEffects(game, ui);
const renderer = createRenderer(canvas, game, fx, ui);
const audio = createAudio({ muted: ui.muted });
const $ = (id) => document.getElementById(id);
const escape = (value) => String(value).replace(/[&<>"']/g, (char) => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[char]));
let selectedDefense = 'pushProtection', selectedStage = 1, selectedHold = 0;
function eventText(entry) {
  const identity = entry.id ? `#${entry.id} ${t(`kind_${entry.kind}`)} · ` : '';
  const detail = entry.detail
    ? ` · ${t(`${DEFENSES.some((defense) => defense.id === entry.detail) ? 'defense' : entry.event === 'held' ? 'hold' : 'kind'}_${entry.detail}`)}`
    : '';
  return `${entry.at}s · ${identity}${t(`event_${entry.event}`)}${detail}`;
}
function applyOptions() {
  $('defense-select').innerHTML = DEFENSES.map((defense) => `<option value="${defense.id}">${escape(t(`defense_${defense.id}`))} · ${defense.cost}</option>`).join('');
  $('stage-select').innerHTML = STAGES.map((stage, index) => `<option value="${index}">${index + 1} · ${escape(t(`stage_${stage}`))}</option>`).join('');
  $('defense-select').value = selectedDefense;
  $('stage-select').value = selectedStage;
}
function syncGameUi() {
  const enabled = controllable();
  $('health').textContent = game.health;
  $('health-meter').value = game.health;
  $('shipments').textContent = `${game.shipped} / ${RULES.target}`;
  $('ship-meter').value = game.shipped;
  $('budget').textContent = game.budget;
  $('remaining').textContent = `${Math.max(0, Math.ceil(RULES.duration - game.time))}s`;
  $('wave').textContent = t('wave', { wave: Math.min(3, Math.floor(game.spawned / 10) + 1), count: game.spawned });
  const next = game.schedule.slice(game.spawned).find((entry) => entry.kind !== 'safe');
  $('next-threat').textContent = `${t('nextThreat')}: ${next ? t('nextIn', { kind: t(`kind_${next.kind}`), seconds: Math.max(0, Math.ceil(next.at - game.time)) }) : t('noThreats')}`;
  $('speed').setAttribute('aria-pressed', String(ui.speed === 2));
  const defense = DEFENSES.find((entry) => entry.id === selectedDefense);
  const level = game.defenses[defense.id] ?? 0;
  $('defense-description').textContent = `${t(`desc_${defense.id}`)} ${t('defenseStatus', { name: t(`defense_${defense.id}`), level, stage: `${defense.stage + 1} ${t(`stage_${STAGES[defense.stage]}`)}` })}`;
  $('place').textContent = t('place', { cost: defense.cost });
  $('upgrade').textContent = t('upgrade', { cost: upgradeCost(defense) });
  $('sell').textContent = t('sell', { cost: level ? sellValue(defense, level) : 0 });
  $('place').disabled = !enabled || level > 0 || selectedStage !== defense.stage || game.budget < defense.cost;
  $('upgrade').disabled = !enabled || level !== 1 || game.budget < upgradeCost(defense);
  $('sell').disabled = !enabled || !level;
  const installedKey = `${JSON.stringify(game.defenses)}:${getLang()}`;
  if ($('installed').dataset.key !== installedKey) {
    $('installed').dataset.key = installedKey;
    $('installed').innerHTML = DEFENSES.filter((entry) => game.defenses[entry.id]).map((entry) => `<button data-defense="${entry.id}">${escape(t(`defense_${entry.id}`))} · ${game.defenses[entry.id]}</button>`).join('');
  }
  const holds = game.packets.filter((packet) => !packet.done && packet.hold);
  $('no-holds').hidden = holds.length > 0;
  $('hold-controls').hidden = !holds.length;
  if (!holds.some((packet) => packet.id === selectedHold)) selectedHold = holds[0]?.id ?? 0;
  const holdKey = `${holds.map((packet) => packet.id).join(',')}:${getLang()}`;
  if ($('hold-select').dataset.key !== holdKey) {
    $('hold-select').dataset.key = holdKey;
    $('hold-select').innerHTML = holds.map((packet) => `<option value="${packet.id}">#${packet.id} ${escape(t(`kind_${packet.kind}`))}</option>`).join('');
  }
  $('hold-select').value = selectedHold;
  const packet = holds.find((entry) => entry.id === selectedHold);
  if (packet) {
    $('hold-info').textContent = t('holdInfo', { id: packet.id, kind: t(`kind_${packet.kind}`), reason: t(`hold_${packet.hold.reason}`), seconds: Math.max(0, Math.ceil(RULES.holdTime - game.time + packet.hold.since)) });
    const proposal = packet.kind === 'code' && Boolean(game.defenses.autofix);
    $('autofix-hint').hidden = !proposal;
    const cost = proposal ? 0 : RULES.repairCost;
    $('repair').textContent = t('repair', { cost });
    $('repair').disabled = !enabled || game.budget < cost || ['safe','secret','leaked'].includes(packet.kind);
    $('return').disabled = !enabled;
    $('approve').disabled = !enabled;
  }
  $('risk-counts').textContent = t('riskCounts', { keys: game.keys.length, debt: game.debt.length });
  $('revoke').disabled = !enabled || !game.keys.length || game.budget < RULES.revokeCost;
  $('fix-debt').disabled = !enabled || !game.debt.length || game.budget < RULES.debtCost;
  if (ui.dialog === 'result' && !$('result-review')) {
    const result = ui.lastResult;
    $('dialog-title').textContent = t(result.won ? 'won' : 'lost');
    const review = document.createElement('section');
    review.id = 'result-review';
    review.innerHTML = `<p>${escape(t(`reason_${result.reason}`))}</p><p>${escape(t('resultStats', result))}</p>
      <p>${escape(t('riskCounts', result))}</p><h3>${escape(t('review'))}</h3><p>${escape(t('reviewHint'))}</p>
      <details><summary>${escape(t('review'))}</summary><ol class="review-list">${result.timeline.map((entry) => `<li>${escape(eventText(entry))}</li>`).join('')}</ol></details>`;
    $('overlay').querySelector('.result').after(review);
    review.after($('overlay').querySelector('.row'));
    $('overlay').querySelector('.primary').focus({ preventScroll: true });
    $('overlay').scrollTop = 0;
  }
}
function perform(fn) {
  if (!controllable() || !fn()) { hud.announce(t('actionFailed')); return false; }
  audio.unlock();
  audio.play('click');
  syncGameUi();
  return true;
}

function persist() {
  Object.assign(progress, { lang: getLang(), muted: ui.muted, reduced: ui.reduced });
  if (storage) hud.warning(saveProgress(storage, progress));
}

const controllable = () => game.status === 'playing' && !ui.paused && !ui.menuOpen;
const actions = {
  start() {
    resetGame(game, { seed: game.seed });
    ui.paused = false;
    ui.speed = 1;
    hud.close();
    startGame(game);
    canvas.focus();
    audio.unlock();
    audio.play('start');
  },
  resume() {
    ui.paused = false;
    hud.close();
    canvas.focus();
  },
  showMenu() {
    hud.showMenu();
  },
  togglePause() {
    if (game.status !== 'playing' || ui.menuOpen) return;
    ui.paused = !ui.paused;
    hud.announce(t(ui.paused ? 'paused' : 'resume'));
  },
  toggleMute() {
    ui.muted = audio.toggleMute();
    audio.unlock();
    audio.play('click');
    persist();
  },
  toggleLang() {
    setLang(getLang() === 'ja' ? 'en' : 'ja');
    persist();
  },
  toggleReduced(reduced) {
    ui.reduced = reduced;
    if (reduced) fx.clear();
    document.body.classList.toggle('reduced', reduced);
    persist();
  },
  toggleSpeed() { ui.speed = ui.speed === 1 ? 2 : 1; },
  place(id = selectedDefense, stage = selectedStage) { return perform(() => placeDefense(game, id, stage)); },
  upgrade(id = selectedDefense) { return perform(() => upgradeDefense(game, id)); },
  sell(id = selectedDefense) { return perform(() => sellDefense(game, id)); },
  resolve(action, id = selectedHold) { return perform(() => resolveHold(game, id, action)); },
  revoke() { return perform(() => revokeKeys(game)); },
  fixDebt() { return perform(() => fixDebt(game)); },
};

const hud = createHud(game, ui, actions, progress, {
  onLang: applyOptions,
  syncKey: () => [Math.floor(game.time),game.shipped,game.budget,game.health,game.spawned,game.timeline.length,ui.speed,ui.dialog,selectedDefense,selectedStage,selectedHold].join(','),
  onSync: syncGameUi,
});
document.body.classList.toggle('reduced', ui.reduced);
hud.applyLang();
hud.warning(loaded.warning);

on(game, 'reset', () => hud.renderLatestCard());
on(game, 'notice', (entry) => {
  if (['held','detected','escaped','keyFound','debtFound','riskDamage','revoked','debtFixed'].includes(entry.event)) hud.announce(eventText(entry));
});
on(game, 'cardUnlocked', ({ card }) => {
  recordCards(progress, [card.id]);
  persist();
  hud.renderLatestCard();
  hud.banner(loc(card.title));
  hud.announce(t('cardUnlocked', { title: loc(card.title) }));
  audio.play('card');
});
on(game, 'gameOver', (data) => {
  const result = { ...data, ...recordResult(progress, data) };
  persist();
  audio.play('gameOver');
  hud.announce(`${t('gameOver')} ${t('resultSummary', data)}`);
  hud.showResult(result);
});

window.addEventListener('keydown', (ev) => {
  if (ui.menuOpen || ev.target.closest?.('input,select,textarea,summary')) return;
  if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
  const key = ev.key.length === 1 ? ev.key.toLowerCase() : ev.key;
  if (ev.repeat && ['p', 'Escape', 'm', 'l'].includes(key)) return;
  if (key === 'p' || key === 'Escape') return actions.togglePause();
  if (key === 'm') return actions.toggleMute();
  if (key === 'l') return actions.toggleLang();
  if (!controllable() || ev.target.closest?.('button')) return;
  if (ev.repeat) return;
  if (key === 'f') return actions.toggleSpeed();
  if (key === 'k') return actions.revoke();
  if (key === 'd') return actions.fixDebt();
  const firstHold = game.packets.find((packet) => !packet.done && packet.hold);
  if (firstHold && ['r','b','a'].includes(key)) return actions.resolve({ r:'repair', b:'return', a:'approve' }[key], firstHold.id);
});

$('defense-select').addEventListener('change', (ev) => {
  selectedDefense = ev.target.value;
  selectedStage = DEFENSES.find((entry) => entry.id === selectedDefense).stage;
  $('stage-select').value = selectedStage;
  syncGameUi();
});
$('stage-select').addEventListener('change', (ev) => { selectedStage = Number(ev.target.value); syncGameUi(); });
$('hold-select').addEventListener('change', (ev) => { selectedHold = Number(ev.target.value); syncGameUi(); });
$('installed').addEventListener('click', (ev) => {
  const id = ev.target.closest('[data-defense]')?.dataset.defense;
  if (!id) return;
  selectedDefense = id;
  selectedStage = DEFENSES.find((entry) => entry.id === id).stage;
  $('defense-select').value = id;
  $('stage-select').value = selectedStage;
  syncGameUi();
});
for (const [id, action] of Object.entries({
  place: () => actions.place(), upgrade: () => actions.upgrade(), sell: () => actions.sell(),
  repair: () => actions.resolve('repair'), return: () => actions.resolve('return'), approve: () => actions.resolve('approve'),
  revoke: () => actions.revoke(), 'fix-debt': () => actions.fixDebt(), speed: () => actions.toggleSpeed(),
})) $(id).addEventListener('click', action);

document.addEventListener('visibilitychange', () => {
  if (document.hidden && game.status === 'playing' && !ui.menuOpen) ui.paused = true;
});
window.addEventListener('resize', renderer.resize);
document.fonts?.ready.then(renderer.resize);

let last = performance.now(), accumulator = 0;
function frame(now) {
  const elapsed = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (controllable()) accumulator += elapsed * ui.speed;
  else accumulator = 0;
  while (accumulator >= STEP) { update(game, STEP); accumulator -= STEP; }
  fx.update(elapsed);
  renderer.draw(now / 1000);
  hud.sync();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
hud.showMenu();

Object.defineProperty(window, '__app', { value: Object.freeze({ game, ui, actions: Object.freeze(actions), hud, progress, fx }), writable: false });
