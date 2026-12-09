import type { AssetId } from './AudioAssets';

export const cueSounds: Readonly<Record<string, AssetId>> = {
  'tree-ignition': 'lights', 'ribbon-awakening': 'ribbon', 'star-ignition': 'star',
  'coco-appearance': 'coco-soft', 'gift-open': 'gift-open', 'greeting-reveal': 'greeting',
};

export const syncThreshold = .042;
export function playbackOffset(offset: number, elapsed: number, duration: number, loop: boolean) {
  const position = Math.max(0, offset + elapsed);
  return loop ? position % duration : Math.min(duration, position);
}
