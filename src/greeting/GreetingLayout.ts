import type { Card } from '../personalization/config';

const segments = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
export function wrap(text: string, width: number, measure: (s: string) => number) {
  const result: string[] = [];
  for (const paragraph of text.split('\n')) {
    let line = '';
    for (const token of paragraph.match(/[a-zA-Z0-9’'-]+|[^a-zA-Z0-9’'-]+/gu) ?? []) {
      if (/^[a-zA-Z0-9]/.test(token) && measure(token) <= width) {
        if (measure(line + token) > width) {
          result.push(line.trimEnd());
          line = '';
        }
        line += token;
      } else
        for (const { segment } of segments.segment(token)) {
          if (line && measure(line + segment) > width) {
            const last = Array.from(segments.segment(line)).at(-1)?.segment ?? '';
            const carry = /[，。！？、；：”）]/u.test(segment) || /[（“]/u.test(last) ? last : '';
            result.push(line.slice(0, line.length - carry.length).trimEnd());
            line = carry;
          }
          if (line || segment.trim()) line += segment;
        }
    }
    result.push(line);
  }
  return result;
}

export function layout(c: Card, w: number, h: number) {
  const portrait = h > w;
  const story = c.layout === 'Winter Story';
  const minimal = c.layout === 'Minimal Gold';
  const romance = c.layout === 'Romantic Portrait';
  const fraction = story ? 0.51 : minimal ? 0.34 : romance ? 0.44 : 0.4;
  const width = portrait ? w : Math.round(w * fraction);
  const height = portrait ? Math.round(h * fraction) : h;
  return {
    width,
    height,
    story,
    minimal,
    romance,
    x: portrait || !romance ? 0 : w - width,
    y: portrait ? h - height : 0,
    sceneX: portrait || romance ? 0 : width,
    sceneW: portrait ? w : w - width,
    sceneH: portrait ? h - height : h,
  };
}

export const dedication = (c: Card) =>
  c.recipient &&
  (c.language === '中文'
    ? '致  ' + c.recipient
    : (c.language === 'English' ? 'For  ' : '致  /  For  ') + c.recipient);
export const sign = (c: Card) =>
  [c.signature, [c.sender, c.cat ? c.pet : ''].filter(Boolean).join(c.language === '中文' ? ' 与 ' : ' & ')]
    .filter(Boolean)
    .join('  ·  ');
