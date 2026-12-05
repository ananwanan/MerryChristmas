# Decoration resource lifecycle

Each DecorationSystem owns its geometry, physical materials, canvas textures, instance batches and light objects through a ResourceManager. The tree and ground roots borrow those resources for the lifetime of the owner. A second owner exists only while debug overlays are active. Temporary geometry used to build a merged mesh is released as soon as the merge completes.

Gift click targets register with WinterEnvironment. Each registration returns a cleanup callback. Reconfiguration and disposal remove registrations. A new decoration system preserves transitions by stable ID across quality, seed and theme changes. During WebGL context loss, Three.js invalidates renderer-side objects. Decorations keep the CPU-side meshes, textures and transitions available to Three.js for upload after restoration. Scene disposal also removes the roots and releases all decoration-owned resources.

The application handles pointer input through abortable root listeners so canvas replacement and remount share the same event path.
