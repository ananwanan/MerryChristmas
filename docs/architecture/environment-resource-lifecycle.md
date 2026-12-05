# Environment resource lifecycle

`ChristmasTreeScene` owns the winter module alongside the tree worker, shared particles and lighting. A single environment graphics scope owns the terrain, mesh prototypes, instancing attributes, box overlays, cottage batches, lighting objects, sky and smoke materials, and collision texture. Individual batches borrow prototypes. Lights belong to their object groups. The renderer owns the shared PMREM targets.

The layout is CPU data. Regenerating from a different environment seed rebuilds the layout and a candidate graphics scope before replacing the current scope. Quality changes reuse the same layout. Layer toggles adjust visibility, uniforms and light intensity. Turning off the whole environment hides its existing graphics until it is enabled again or the scene is disposed. Tree regeneration updates particle and tree resources without rebuilding the surroundings.

On context loss the winter scope and five particle batches detach and release their graphics explicitly. The SceneManager can then release the remaining tree and backdrop registrations. Restore uses the retained layout and configuration, installs a new height texture, and rebinds snowfall after the texture exists. Context restore preserves the selected view and clock. Page visibility and the reduced-motion setting use the existing frame-loop controls.

Use renderer registrations to compare warmed resource states. Geometry and texture counts become populated when resources first render. A frustum change can warm more geometry or program variants. Raw WebGL buffer bytes and process VRAM are unavailable from this interface.
