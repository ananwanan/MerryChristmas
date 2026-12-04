import { CanvasTexture, NoColorSpace, SRGBColorSpace, TextureLoader } from 'three';

type Disposable = { dispose(): void };

/** One owner per resource. Borrowers may share it for the lifetime of the owner. */
export class ResourceManager {
  private readonly resources = new Set<Disposable>();
  private readonly released = new WeakSet<Disposable>();
  private closed = false;

  own<T extends Disposable>(resource: T): T {
    if (this.closed) this.release(resource);
    else this.resources.add(resource);
    return resource;
  }

  defer(cleanup: () => void) { this.own({ dispose: cleanup }); }

  canvasTexture(canvas: HTMLCanvasElement, color: boolean) {
    const texture = this.own(new CanvasTexture(canvas));
    texture.colorSpace = color ? SRGBColorSpace : NoColorSpace;
    return texture;
  }

  async loadTexture(url: string, color: boolean) {
    if (this.closed) throw new DOMException('Resource owner disposed', 'AbortError');
    const texture = this.own(await new TextureLoader().loadAsync(url));
    if (this.closed) throw new DOMException('Resource owner disposed', 'AbortError');
    texture.colorSpace = color ? SRGBColorSpace : NoColorSpace;
    return texture;
  }

  dispose() {
    if (this.closed) return;
    this.closed = true;
    const resources = [...this.resources].reverse();
    this.resources.clear();
    const errors: unknown[] = [];
    for (const resource of resources) {
      try { this.release(resource); } catch (error) { errors.push(error); }
    }
    if (errors.length) throw new AggregateError(errors, 'Resource cleanup failed');
  }

  private release(resource: Disposable) {
    if (this.released.has(resource)) return;
    this.released.add(resource);
    resource.dispose();
  }
}
