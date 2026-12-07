import { STORAGE_KEY } from './config.js';
import { CARDS } from './content.js';
import { LANGS, DEFAULT_LANG } from './i18n.js';

export { STORAGE_KEY };
export const freshProgress = () => ({ version: 1, best: 0, plays: 0, cards: [], lang: DEFAULT_LANG, muted: true, reduced: false });

function valid(data) {
  return data && typeof data === 'object' && !Array.isArray(data) && data.version === 1 &&
    Number.isSafeInteger(data.best) && data.best >= 0 &&
    Number.isSafeInteger(data.plays) && data.plays >= 0 &&
    Array.isArray(data.cards) && new Set(data.cards).size === data.cards.length &&
    data.cards.every((id) => CARDS.some((card) => card.id === id)) &&
    LANGS.includes(data.lang) && typeof data.muted === 'boolean' && typeof data.reduced === 'boolean';
}

export function loadProgress(storage) {
  try {
    if (!storage) return { data: freshProgress(), warning: 'storageUnavailable' };
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return { data: freshProgress(), warning: null };
    const data = JSON.parse(raw);
    return valid(data) ? { data, warning: null } : { data: freshProgress(), warning: 'storageInvalid' };
  } catch (error) {
    return { data: freshProgress(), warning: error instanceof SyntaxError ? 'storageInvalid' : 'storageUnavailable' };
  }
}

export function saveProgress(storage, data) {
  if (!storage) return 'saveFailed';
  try { storage.setItem(STORAGE_KEY, JSON.stringify(data)); return null; }
  catch { return 'saveFailed'; }
}

export function recordCards(progress, cards) {
  const newCards = [...new Set(cards)].filter((id) => !progress.cards.includes(id));
  progress.cards = CARDS.map((card) => card.id).filter((id) => progress.cards.includes(id) || newCards.includes(id));
  return newCards;
}

export function recordResult(progress, { score, cards }) {
  const newBest = score > progress.best;
  if (newBest) progress.best = score;
  progress.plays++;
  const newCards = recordCards(progress, cards);
  return { newBest, newCards };
}
