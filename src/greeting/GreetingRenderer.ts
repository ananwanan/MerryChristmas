import type { Engine } from '../core/Engine';
import type { Card } from '../personalization/config';
import { dedication, layout, sign, wrap } from './GreetingLayout';

export function canvas(w: number, h: number) {
  const el = document.createElement('canvas');
  el.width = w;
  el.height = h;
  const ctx = el.getContext('2d');
  if (!ctx) throw Error('Canvas unavailable');
  return ctx;
}

export function renderCard(ctx: CanvasRenderingContext2D, c: Card, scene: HTMLCanvasElement, proof = false) {
  const resolution = Math.min(ctx.canvas.width, ctx.canvas.height) / 1080;
  const w = ctx.canvas.width / resolution,
    h = ctx.canvas.height / resolution;
  ctx.setTransform(resolution, 0, 0, resolution, 0, 0);
  const { width, height, x, y, sceneX, sceneW, sceneH, story, minimal, romance } = layout(c, w, h);
  const unit = Math.min(w, h);
  const gold = c.theme === 'Winter Wonderland' ? '#cceaff' : romance ? '#ffcebd' : '#efd099';
  const gradient = ctx.createLinearGradient(x, y, x + width, y + height);
  gradient.addColorStop(0, romance ? '#382434' : c.theme === 'Golden Romance' ? '#382f29' : '#172d46');
  gradient.addColorStop(1, '#070f20');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, w, h);
  const scale = Math.max(sceneW / scene.width, sceneH / scene.height);
  ctx.drawImage(
    scene,
    (scene.width - sceneW / scale) / 2,
    (scene.height - sceneH / scale) / 2,
    sceneW / scale,
    sceneH / scale,
    sceneX,
    0,
    sceneW,
    sceneH,
  );
  if (proof) {
    const wash = {
      'Classic Christmas': '#aa240708',
      'Golden Romance': '#ffb54230',
      'Winter Wonderland': '#69bcff29',
      'Cozy Christmas': '#ff6e1925',
      'Silent Night': '#02103e66',
    }[c.theme];
    ctx.fillStyle = wash;
    ctx.fillRect(sceneX, 0, sceneW, sceneH);
  }
  ctx.strokeStyle = gold + '99';
  ctx.lineWidth = unit * 0.001;
  const inset = unit * 0.022;
  if (!minimal) ctx.strokeRect(inset, inset, w - 2 * inset, h - 2 * inset);
  ctx.save();
  ctx.translate(x, y);
  const max = width * 0.81;
  const fields = [
    [dedication(c), 0.8, gold],
    [c.title, minimal ? 2.05 : 1.76, gold],
    [c.subtitle, 0.89, '#ffefd6'],
    [c.body, 1, '#fff8ed'],
    [sign(c), 0.86, gold],
    [c.date, 0.68, gold],
  ] as const;
  let base = Math.min(unit * 0.031, width * (minimal ? 0.045 : 0.052));
  function typeset() {
    return fields.flatMap(([text, factor, color], i) => {
      if (!text) return [];
      const size = base * factor;
      const font =
        (i === 4 ? 'italic ' : '') + size + 'px Georgia, "Songti SC", "Microsoft YaHei", "Noto Serif CJK SC", serif';
      ctx.font = font;
      const lines = wrap(text, max, (s) => ctx.measureText(s).width);
      const gap = base * (i === 3 || i === 4 ? 1.4 : 0.48);
      return [{ font, color, lines, gap, step: size * 1.52, total: lines.length * size * 1.52 + gap }];
    });
  }
  let blocks = typeset();
  const total = () => blocks.reduce((n, b) => n + b.total, 0);
  while (total() > height * 0.81 && base > unit * 0.003) {
    base *= 0.93;
    blocks = typeset();
  }
  if (total() > height * 0.84) {
    ctx.restore();
    throw Error('Shorten the message');
  }
  let top = (height - total()) / 2;
  const center = width / 2;
  ctx.textAlign = story ? 'left' : 'center';
  ctx.textBaseline = 'middle';
  ctx.strokeStyle = gold;
  ctx.beginPath();
  ctx.moveTo(center - unit * 0.06, top - base);
  ctx.lineTo(center + unit * 0.06, top - base);
  ctx.stroke();
  ctx.fillStyle = gold;
  ctx.save();
  ctx.translate(center, top - base);
  ctx.rotate(Math.PI / 4);
  ctx.fillRect(-unit * 0.005, -unit * 0.005, unit * 0.01, unit * 0.01);
  ctx.restore();
  for (const b of blocks) {
    ctx.font = b.font;
    ctx.fillStyle = b.color;
    top += b.gap;
    for (const line of b.lines) {
      ctx.fillText(line, story ? (width - max) / 2 : center, top + b.step / 2, max);
      top += b.step;
    }
  }
  ctx.restore();
  return base / unit;
}

export function photograph(engine: Engine, c: Card, w: number, h: number) {
  const { sceneW, sceneH } = layout(c, w, h);
  const scene = engine.photograph(sceneW, sceneH).canvas;
  try {
    const ctx = canvas(w, h);
    try {
      renderCard(ctx, c, scene);
      return ctx;
    } catch (error) {
      ctx.canvas.width = 0;
      throw error;
    }
  } finally {
    scene.width = 0;
  }
}
