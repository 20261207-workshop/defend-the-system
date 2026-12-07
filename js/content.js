export const CARDS = [
  {
    id: 'sampleCard',
    title: { ja: 'サンプル学習カード', en: 'Sample learning card' },
    body: {
      ja: 'これはテンプレートの仮カードです。ゲームの進行に合わせて表示したい学習内容へ置き換えてください。',
      en: 'This is a placeholder template card. Replace it with course material unlocked through gameplay.',
    },
  },
];

export const cardById = (id) => CARDS.find((card) => card.id === id) || null;
