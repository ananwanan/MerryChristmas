export const renderViews = ['beauty', 'base-color', 'world-normal', 'roughness', 'depth', 'ao', 'shadow'] as const;
export type RenderView = (typeof renderViews)[number];

export function materialView(view: RenderView) {
  switch (view) {
    case 'base-color': return 1;
    case 'world-normal': return 2;
    case 'roughness': return 3;
    case 'shadow': return 4;
    default: return 0;
  }
}
