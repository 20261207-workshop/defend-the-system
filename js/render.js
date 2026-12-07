import { CANVAS, STAGES, DEFENSES, RULES } from './config.js';
import { t } from './i18n.js';

export function createRenderer(canvas, game, fx, ui) {
  const ctx = canvas.getContext('2d');
  let colors, points, width, height, compact;
  function resize() {
    const ratio = Math.min(devicePixelRatio || 1, 2);
    width = Math.min(CANVAS.width, canvas.parentElement.clientWidth);
    compact = width < 600;
    const columns = compact ? 2 : 4;
    height = compact ? 600 : CANVAS.height;
    points = STAGES.map((_, index) => {
      const row = Math.floor(index / columns);
      const column = row % 2 ? columns - 1 - index % columns : index % columns;
      return [(column + 0.5) * width / columns, 75 + row * (compact ? 95 : 105)];
    });
    canvas.style.aspectRatio = `${width} / ${height}`;
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    const css = getComputedStyle(document.documentElement);
    colors = Object.fromEntries(['bg','panel','line','text','muted','cyan','gold','green','red'].map((name) => [name, css.getPropertyValue(`--${name}`).trim()]));
  }
  function text(value, x, y, color, size = 14) {
    ctx.font = `${size}px "Yu Gothic UI", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillStyle = color;
    ctx.fillText(value, x, y);
  }
  function draw() {
    ctx.fillStyle = colors.bg;
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = colors.panel;
    ctx.lineWidth = 1;
    for (let x = 0; x < width; x += 30) { ctx.beginPath(); ctx.moveTo(x,0); ctx.lineTo(x,height); ctx.stroke(); }
    for (let y = 0; y < height; y += 30) { ctx.beginPath(); ctx.moveTo(0,y); ctx.lineTo(width,y); ctx.stroke(); }
    ctx.strokeStyle = colors.line; ctx.lineWidth = 8;
    ctx.beginPath();
    points.forEach(([x,y], i) => i ? ctx.lineTo(x,y) : ctx.moveTo(x,y));
    ctx.stroke();
    ctx.fillStyle = colors.muted;
    for (let index = 0; index < points.length - 1; index++) {
      const [x,y] = points[index], [nextX,nextY] = points[index + 1];
      const angle = Math.atan2(nextY - y, nextX - x);
      ctx.save(); ctx.translate((x + nextX)/2, (y + nextY)/2); ctx.rotate(angle);
      ctx.beginPath(); ctx.moveTo(6,0); ctx.lineTo(-4,-4); ctx.lineTo(-4,4); ctx.closePath(); ctx.fill(); ctx.restore();
    }
    points.forEach(([x,y], index) => {
      const equipped = DEFENSES.filter((defense) => defense.stage === index && game.defenses[defense.id]);
      ctx.fillStyle = equipped.length ? colors.cyan : colors.muted;
      ctx.beginPath(); ctx.arc(x,y,13,0,Math.PI*2); ctx.fill();
      text(String(index + 1).padStart(2,'0'), x, y + 5, colors.bg, 13);
      text(t(`stage_${STAGES[index]}`), x, y - 30, colors.text, compact ? 12 : 14);
      text(equipped.length ? t('equipped', { count: equipped.length, level: Math.max(...equipped.map((defense) => game.defenses[defense.id])) }) : '', x, y + 35, colors.cyan, 11);
    });
    const heldAt = {};
    for (const packet of game.packets) {
      if (packet.done) continue;
      const index = Math.min(packet.stage, 10);
      const [x,y] = points[index];
      const [nextX,nextY] = points[Math.min(index + 1,10)];
      const progress = ui.reduced || packet.hold ? 0 : packet.clock / RULES.stageTime;
      let px = x + (nextX - x) * progress, py = y + (nextY - y) * progress;
      if (packet.hold) { heldAt[index] = (heldAt[index] ?? 0) + 1; py += 19 * heldAt[index]; }
      const safe = packet.kind === 'safe';
      ctx.fillStyle = packet.hold ? colors.gold : safe ? colors.green : colors.red;
      ctx.beginPath();
      if (packet.hold) ctx.rect(px-10,py-10,20,20);
      else if (safe) ctx.arc(px,py,11,0,Math.PI*2);
      else { ctx.moveTo(px,py-14); ctx.lineTo(px+14,py); ctx.lineTo(px,py+14); ctx.lineTo(px-14,py); ctx.closePath(); }
      ctx.fill();
      text(String(packet.id), px, py+4, colors.bg, 11);
    }
    if (ui.paused) {
      ctx.fillStyle = `${colors.bg}dd`; ctx.fillRect(0,0,width,height);
      text(t('paused'),width/2,height/2,colors.gold,26);
      text(t('pausedHint'),width/2,height/2+35,colors.text,compact ? 11 : 16);
    }
  }
  resize();
  return { draw, resize };
}
