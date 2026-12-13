import { test, expect } from '@playwright/test';
import {
  defaults,
  parseCard,
  Personalization,
  sceneSettings,
  themes,
  maxBytes,
} from '../../src/personalization/config';
import { wrap, layout, sign } from '../../src/greeting/GreetingLayout';

test('example, legacy fields, multilingual Unicode and data-only roundtrip', () => {
  const card = parseCard(
    JSON.stringify({ version: 0, pet: '可可🐾', body: '圣诞快乐！\nI ♥ é. <script>alert(1)</script>' }),
  );
  expect(sign(card)).toContain('可可🐾');
  expect(card.body).toContain('<script>');
  expect(parseCard(JSON.stringify(card))).toEqual({ ...defaults, pet: card.pet, body: card.body });
});
test('strict schema rejects damaged, oversized, deeply nested and out-of-range data', () => {
  for (const raw of [
    '{',
    'null',
    ' '.repeat(maxBytes + 1),
    JSON.stringify({ version: 1 }),
    ...[
      { version: 2 },
      { theme: 'Other' },
      { lights: false },
      { cat: 1 },
      { body: 'a'.repeat(361) },
      { body: '\n'.repeat(12) },
      { date: '2026-02-30' },
      { pet: '\ud800' },
      { snow: -1 },
      { snow: 1.01 },
      { url: 'https://invalid.test/' },
      { body: [[[[['!']]]]] },
      { gifts: [] },
      { gifts: defaults.gifts.map((g) => ({ ...g, id: 'gift-2' })) },
      { gifts: defaults.gifts.map((g) => ({ ...g, color: 'url(a)' })) },
    ].map((p) => JSON.stringify({ ...defaults, ...p })),
  ])
    expect(() => parseCard(raw)).toThrow();
  expect(parseCard(JSON.stringify({ ...defaults, body: '雪'.repeat(360) })).body).toHaveLength(360);
});
test('draft cancellation, atomic rejection and session fallback without storage', () => {
  const store = new Personalization();
  const draft = store.draft();
  draft.gifts[1].body = '雪';
  expect(store.current.gifts[1].body).not.toBe('雪');
  expect(() => store.apply({ ...draft, version: 5 })).toThrow();
  expect(store.current).toEqual(defaults);
  expect(store.apply(draft, true)).toBe(false);
  expect(store.current.gifts[1].body).toBe('雪');
  expect(store.current.gifts[0].body).not.toEqual(store.current.gifts[1].body);
});
test('five mapped scenes leave message content out of rendering settings', () => {
  const mapped = Object.keys(themes).map((theme) => sceneSettings(parseCard(JSON.stringify({ ...defaults, theme }))));
  expect(new Set(mapped.map((s) => JSON.stringify(s))).size).toBe(5);
  for (const s of mapped) expect(s).not.toHaveProperty('pet');
});
test('graphemes, punctuation, paragraphs and independent scene bounds', () => {
  const lines = wrap('ABC winter\n雪花飞舞，快乐！\n👩‍👩‍👧‍👧é', 6, (s) => [...new Intl.Segmenter().segment(s)].length);
  expect(lines).toEqual(['ABC', 'winter', '雪花飞舞，快', '乐！', '👩‍👩‍👧‍👧é']);
  for (const [w, h] of [
    [1920, 1080],
    [1080, 1920],
    [1080, 1080],
  ]) {
    const l = layout(defaults, w, h);
    expect(l.width * l.height + l.sceneW * l.sceneH).toBe(w * h);
  }
});
