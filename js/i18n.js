const ja = {
  title: '学習ゲームテンプレート',
  tagline: 'ここから新しいゲームを作る',
  score: 'スコア',
  best: 'ハイスコア',
  cards: '学習カード',
  latestCard: '最新の学習カード',
  noCardYet: '条件を満たすと、ここに学習カードが表示されます。',
  menu: 'メニュー',
  pause: '一時停止',
  resume: '再開',
  mute: 'サウンド',
  lang: 'EN',
  reduced: '動きを減らす',
  start: 'スタート',
  retry: 'もう一度',
  restart: '最初から',
  toMenu: 'メニューへ',
  intro: 'これは新しい学習ゲームを作るための最小テンプレートです。js/rules.js・js/state.js・js/render.js にゲームの仕組みを足して使います。',
  controls: '操作方法',
  keyPause: 'P / Esc : 一時停止',
  keyOther: 'M : サウンド ・ L : 言語',
  touchControls: 'タッチ操作',
  ready: 'スタートを押してください',
  playingHint: 'ここにゲーム画面を描画します（js/render.js）',
  paused: '一時停止中',
  pausedHint: 'P キーまたは「一時停止」ボタンで再開',
  gameOver: 'ゲーム終了',
  cardUnlocked: '学習カード獲得: {title}',
  newBest: 'ハイスコア更新!',
  resultSummary: 'スコア {score}',
  earned: 'このプレイで獲得したカード',
  noneEarned: '今回は学習カードを獲得できませんでした。',
  collection: '学習カード図鑑 ({count}/{total})',
  lockedCard: '未獲得 — プレイで解放',
  storageUnavailable: '保存領域を利用できません。プレイはできますが、記録は保存されません。',
  storageInvalid: '保存データを読み込めませんでした。初期状態で開始し、次の保存で置き換えます。',
  saveFailed: '記録を保存できませんでした。このままプレイを続けられます。',
  board: 'ゲーム画面',
};

const en = {
  title: 'Learning Game Template',
  tagline: 'Build a new game from here',
  score: 'Score',
  best: 'Best',
  cards: 'Learning cards',
  latestCard: 'Latest learning card',
  noCardYet: 'Meet a goal in play to reveal a learning card here.',
  menu: 'Menu',
  pause: 'Pause',
  resume: 'Resume',
  mute: 'Sound',
  lang: '日本語',
  reduced: 'Reduced motion',
  start: 'Start',
  retry: 'Play again',
  restart: 'Restart',
  toMenu: 'Menu',
  intro: 'This is a minimal template for building a new learning game. Add your game rules, state transitions, and drawing in js/rules.js, js/state.js, and js/render.js.',
  controls: 'Controls',
  keyPause: 'P / Esc : Pause',
  keyOther: 'M : Sound · L : Language',
  touchControls: 'Touch controls',
  ready: 'Press Start',
  playingHint: 'Draw your game here (js/render.js)',
  paused: 'Paused',
  pausedHint: 'Press P or the Pause button to resume',
  gameOver: 'Game finished',
  cardUnlocked: 'Learning card unlocked: {title}',
  newBest: 'New best score!',
  resultSummary: 'Score {score}',
  earned: 'Cards earned this game',
  noneEarned: 'No learning cards earned this time.',
  collection: 'Card collection ({count}/{total})',
  lockedCard: 'Locked — unlock during play',
  storageUnavailable: 'Local storage is unavailable. You can play, but records will not be saved.',
  storageInvalid: 'Saved data could not be read. Starting fresh; the next save will replace it.',
  saveFailed: 'Your record could not be saved. You can keep playing.',
  board: 'Game canvas',
};

export const MESSAGES = { ja, en };
export const LANGS = Object.keys(MESSAGES);
export const DEFAULT_LANG = 'ja';

let lang = DEFAULT_LANG;
const listeners = [];
export const getLang = () => lang;
export function setLang(next) {
  if (!LANGS.includes(next)) throw new Error(`Unsupported language: ${next}`);
  lang = next;
  listeners.forEach((fn) => fn(lang));
}
export const onLangChange = (fn) => listeners.push(fn);
export const loc = (value) => value?.[lang] ?? value?.[DEFAULT_LANG] ?? '';
export function t(key, vars = {}) {
  const text = MESSAGES[lang][key] ?? MESSAGES[DEFAULT_LANG][key];
  return text?.replace(/\{(\w+)\}/g, (_, name) => vars[name] ?? '') ?? key;
}
