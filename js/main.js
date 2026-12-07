import { createGame, resetGame, startGame, update, on } from './state.js';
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
};
const canvas = document.getElementById('board');
const fx = createEffects(game, ui);
const renderer = createRenderer(canvas, game, fx, ui);
const audio = createAudio({ muted: ui.muted });

function persist() {
  Object.assign(progress, { lang: getLang(), muted: ui.muted, reduced: ui.reduced });
  if (storage) hud.warning(saveProgress(storage, progress));
}

const controllable = () => game.status === 'playing' && !ui.paused && !ui.menuOpen;
const actions = {
  start() {
    resetGame(game, { seed: newSeed() });
    ui.paused = false;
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
};

const hud = createHud(game, ui, actions, progress);
document.body.classList.toggle('reduced', ui.reduced);
hud.applyLang();
hud.warning(loaded.warning);

on(game, 'reset', () => hud.renderLatestCard());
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
});

const controlActions = {};
for (const button of document.querySelectorAll('[data-control]')) {
  const action = controlActions[button.dataset.control];
  if (!action) continue;
  button.addEventListener('pointerdown', (ev) => {
    ev.preventDefault();
    audio.unlock();
    if (controllable()) action();
  });
  button.addEventListener('click', (ev) => {
    if (ev.detail === 0 && controllable()) action();
  });
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden && game.status === 'playing' && !ui.menuOpen) ui.paused = true;
});
window.addEventListener('resize', renderer.resize);
document.fonts?.ready.then(renderer.resize);

let last = performance.now(), accumulator = 0;
function frame(now) {
  const elapsed = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (controllable()) accumulator += elapsed;
  else accumulator = 0;
  while (accumulator >= STEP) { update(game, STEP); accumulator -= STEP; }
  fx.update(elapsed);
  renderer.draw(now / 1000);
  hud.sync();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
hud.showMenu();

window.__app = { game, ui, actions, hud, progress, fx };
