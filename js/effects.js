import { on } from './events.js';

export function createEffects(game, ui) {
  const fx = { items: [] };
  fx.clear = () => { fx.items = []; };
  on(game, 'reset', fx.clear);
  fx.update = (dt) => {
    if (ui.reduced) { fx.clear(); return; }
    for (const item of fx.items) item.life -= dt;
    fx.items = fx.items.filter((item) => item.life > 0);
  };
  return fx;
}
