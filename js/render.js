import { CANVAS } from './config.js';
import { t } from './i18n.js';

const FONT = "Chakra, 'Hiragino Sans', 'Hiragino Kaku Gothic ProN', 'Yu Gothic UI', Meiryo, 'Noto Sans JP', sans-serif";

export function createRenderer(canvas, game, fx, ui) {
  const ctx = canvas.getContext('2d');
  const { width: W, height: H } = CANVAS;
  let dpr = 1;

  function resize() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = W * dpr;
    canvas.height = H * dpr;
  }

  function overlay(title, subtitle) {
    ctx.fillStyle = 'rgba(5,9,18,.72)';
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#e4faff';
    ctx.font = `600 24px ${FONT}`;
    ctx.fillText(title, W / 2, H / 2 - 6);
    if (subtitle) {
      ctx.fillStyle = '#9bb2cb';
      ctx.font = `13px ${FONT}`;
      ctx.fillText(subtitle, W / 2, H / 2 + 22);
    }
  }

  function draw(time) {
    void time;
    void fx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#060b15';
    ctx.fillRect(0, 0, W, H);

    ctx.strokeStyle = '#21364c';
    ctx.strokeRect(12.5, 12.5, W - 25, H - 25);

    if (game.status === 'playing' && !ui.paused) {
      ctx.textAlign = 'center';
      ctx.fillStyle = '#9bb2cb';
      ctx.font = `14px ${FONT}`;
      ctx.fillText(t('playingHint'), W / 2, H / 2);
    }

    if (game.status === 'ready') overlay(t('title'), t('ready'));
    else if (game.status === 'over') overlay(t('gameOver'));
    else if (ui.paused) overlay(t('paused'), t('pausedHint'));
  }

  resize();
  return { resize, draw };
}
