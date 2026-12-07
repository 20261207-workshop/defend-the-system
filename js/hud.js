import { CARDS, cardById } from './content.js';
import { t, loc, getLang, onLangChange } from './i18n.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = (n) => n.toLocaleString(getLang() === 'ja' ? 'ja-JP' : 'en-US');

export function createHud(game, ui, actions, progress, options = {}) {
  const {
    resultVars = (result, formatNum) => ({ score: formatNum(result.score) }),
    syncKey = () => '',
    onSync = null,
    onLang = null,
  } = options;
  const dialog = $('overlay');
  let statsKey = '', bannerTimer = 0;

  function cardItem(card, open = false) {
    return `<details class="learn-card"${open ? ' open' : ''}><summary>${esc(loc(card.title))}</summary><p>${esc(loc(card.body))}</p></details>`;
  }

  function collection() {
    return `<h3>${esc(t('collection', { count: progress.cards.length, total: CARDS.length }))}</h3><ol class="collection">${CARDS.map((card) =>
      progress.cards.includes(card.id) ? `<li>${cardItem(card)}</li>` : `<li class="locked">${esc(t('lockedCard'))}</li>`).join('')}</ol>`;
  }

  function openDialog(kind, html) {
    ui.dialog = kind;
    ui.menuOpen = true;
    dialog.innerHTML = html;
    if (!dialog.open) dialog.showModal();
    dialog.querySelector('.primary')?.focus();
  }

  function showMenu() {
    const inGame = game.status === 'playing';
    openDialog('menu', `<h2 id="dialog-title">${esc(t('title'))}</h2>
      <p>${esc(t('intro'))}</p>
      <div class="row">${inGame ? `<button class="primary" data-action="resume">${esc(t('resume'))}</button>` : ''}
        <button ${inGame ? '' : 'class="primary"'} data-action="start">${esc(t(inGame ? 'restart' : 'start'))}</button></div>
      <p class="muted">${esc(t('best'))}: <strong>${num(progress.best)}</strong></p>${collection()}`);
  }

  function showResult(result) {
    ui.lastResult = result;
    const earned = result.cards.map(cardById).filter(Boolean);
    openDialog('result', `<h2 id="dialog-title">${esc(t('gameOver'))}</h2>
      <p class="result">${esc(t('resultSummary', resultVars(result, num)))}</p>
      ${result.newBest ? `<p class="celebrate">${esc(t('newBest'))}</p>` : ''}
      <h3>${esc(t('earned'))}</h3>
      ${earned.length ? earned.map((card) => cardItem(card, true)).join('') : `<p class="muted">${esc(t('noneEarned'))}</p>`}
      <div class="row"><button class="primary" data-action="start">${esc(t('retry'))}</button><button data-action="showMenu">${esc(t('toMenu'))}</button></div>`);
  }

  function close() {
    ui.menuOpen = false;
    ui.dialog = null;
    if (dialog.open) dialog.close();
  }

  function renderLatestCard() {
    const card = cardById(game.cards.at(-1));
    $('card-panel').innerHTML = card
      ? `<h3>${esc(loc(card.title))}</h3><p>${esc(loc(card.body))}</p><small>${game.cards.length} / ${CARDS.length}</small>`
      : `<p class="muted">${esc(t('noCardYet'))}</p>`;
  }

  function applyLang() {
    document.documentElement.lang = getLang();
    document.title = `${t('title')} — ${t('tagline')}`;
    document.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
    document.querySelectorAll('[data-i18n-label]').forEach((el) => el.setAttribute('aria-label', t(el.dataset.i18nLabel)));
    statsKey = '';
    renderLatestCard();
    onLang?.();
    if (ui.dialog === 'menu') showMenu();
    if (ui.dialog === 'result') showResult(ui.lastResult);
  }

  function sync() {
    const key = [game.score, progress.best, ui.paused, ui.muted, ui.reduced, game.status, getLang(), syncKey()].join(':');
    if (key === statsKey) return;
    statsKey = key;
    $('score').textContent = num(game.score);
    $('best').textContent = num(Math.max(progress.best, game.score));
    const pause = $('pause');
    pause.textContent = t('pause');
    pause.setAttribute('aria-pressed', String(ui.paused));
    pause.disabled = game.status !== 'playing';
    $('mute').setAttribute('aria-pressed', String(!ui.muted));
    $('reduced').checked = ui.reduced;
    onSync?.({ num });
  }

  function announce(text) {
    $('live').textContent = text;
  }

  function banner(text) {
    const el = $('banner');
    el.textContent = text;
    el.classList.remove('show');
    void el.offsetWidth;
    el.classList.add('show');
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(() => { el.textContent = ''; el.classList.remove('show'); }, 1400);
  }

  function warning(key) {
    if (!key) return;
    const el = $('storage-warning');
    el.hidden = false;
    el.dataset.i18n = key;
    el.textContent = t(key);
    console.warn(t(key));
  }

  dialog.addEventListener('click', (ev) => {
    const action = ev.target.closest('[data-action]')?.dataset.action;
    if (action) actions[action]();
  });
  dialog.addEventListener('cancel', (ev) => {
    ev.preventDefault();
    if (game.status === 'playing') actions.resume();
  });
  // Browsers may still close a modal on repeated Escape; keep UI state consistent if they do.
  dialog.addEventListener('close', () => {
    if (!ui.menuOpen) return;
    if (game.status === 'playing') actions.resume();
    else if (ui.dialog === 'result') showResult(ui.lastResult);
    else showMenu();
  });
  $('menu').addEventListener('click', () => actions.showMenu());
  $('pause').addEventListener('click', () => actions.togglePause());
  $('mute').addEventListener('click', () => actions.toggleMute());
  $('lang').addEventListener('click', () => actions.toggleLang());
  $('reduced').addEventListener('change', (ev) => actions.toggleReduced(ev.target.checked));
  onLangChange(applyLang);

  return { sync, announce, banner, warning, showMenu, showResult, close, renderLatestCard, applyLang };
}
