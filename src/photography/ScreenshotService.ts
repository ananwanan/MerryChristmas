import type { Engine } from '../core/Engine';

export async function downloadPhotograph(current: Engine, target: string, card: boolean,
  includeGreeting: boolean, greeting: HTMLElement, signal: AbortSignal) {
  const size = card ? (innerHeight > innerWidth ? '1080x1920' : '1920x1080') : target;
  const [w, h] = size ? size.split('x').map(Number) : [current.renderer.width, current.renderer.height];
  const ctx = current.photograph(w, h);
  if (card || includeGreeting) {
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff2d8';
    ctx.shadowColor = '#081222';
    ctx.shadowBlur = 12;
    for (const [index, node] of Array.from(greeting.children).entries()) {
      ctx.font = Math.min(w * .086, h * .1) * (index ? .34 : 1) + 'px Georgia, serif';
      ctx.fillText(node.textContent!, w / 2, h * .085 + Math.min(w, h) * (index ? .14 : .09), w * .9);
    }
  }
  const blob = await new Promise<Blob | null>(resolve => ctx.canvas.toBlob(resolve));
  if (!blob) throw new Error('PNG encoding failed');
  if (signal.aborted) return;
  const link = document.createElement('a');
  link.download = 'Christmas-' + w + 'x' + h + '.png';
  link.href = URL.createObjectURL(blob);
  setTimeout(() => URL.revokeObjectURL(link.href), 3000);
  link.click();
}
