import { treeConfig, treeShapeKey, type TreeConfig } from './TreeConfig';
import { generateTreeMeshData, transferTreeBuffers, type TreeMeshData } from './TreeMeshData';
import type { TreeModel } from './TreeModel';

export interface TreeBuildRequest {
  config: Readonly<TreeConfig>;
  includeModel: boolean;
  force: boolean;
}

export type TreeBuildResult = { data: TreeMeshData } | { error: string };

let previous: TreeModel | undefined;
self.addEventListener('message', ({ data: request }: MessageEvent<TreeBuildRequest>) => {
  try {
    const config = treeConfig(request.config);
    const cached = !request.force && previous && treeShapeKey(previous.config) === treeShapeKey(config) ? previous : undefined;
    const result = generateTreeMeshData(config, cached, request.includeModel);
    previous = result.model;
    self.postMessage({ data: result.data } satisfies TreeBuildResult, { transfer: transferTreeBuffers(result.data) });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : String(error) } satisfies TreeBuildResult);
  }
});
