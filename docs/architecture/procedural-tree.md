# Procedural fir

`ChristmasTreeScene` registers the tree showcase. `TreeConfig` defines a validated tree in meters with an unsigned 32-bit seed. `TreeGenerator` produces `TreeSkeleton` before creating render resources. `TreeModel` exposes the skeleton to particles and ornaments. `ChristmasTree` publishes that model with its Three.js draw objects.

## Shape and determinism

The main stem is a tapered, gently bent cubic Bézier. The whorl height profile, golden-angle phase offset and per-branch offsets spread primary shoots in three dimensions. Variation in junction pitch, sag and rise creates gaps between neighboring shoots. Secondary shoots branch from sampled tangents on the primaries, and tertiary shoots grow from the secondaries. The lateral foliage and downward-sweeping lower branches take cues from the Nordmann fir. Display needles are intentionally bigger than the botanical reference so they remain visible in the full-tree view. [Cambridge University Botanic Garden](https://www.botanic.cam.ac.uk/the-garden/plant-list/abies-nordmanniana/)

The trunk and every branch own a stable numeric ID, immediate parent, primary owner, whorl, parent parameter, cubic centerline, radial taper, elevation, azimuth, bend and conservative bounds. A child starts on its parent centerline, below the surface of the parent tube. The local frame differentiates the cubic and orthogonalizes a reference side against the tangent. The vertical leader uses a separate horizontal reference. `Classic`, `Natural` and `Slender` use different interpolated envelopes and share the same growth rules. Azimuthal harmonics vary the envelope around the tree.

`SeededRandom.fork` creates independent substreams for the trunk, whorls, shoots, needle ranks and snow. Each primary slot reserves an ID range for descendants. Quality changes preserve branch curves and IDs. The `m2.1-…` signature incorporates validated config, quantized Bézier control points and attachment clearance. Floating-point and GPU shading differences may still affect pixels across platforms.

Input validation checks fields, enums, finite numbers and ranges before work reaches the worker. The maximum growth depth is three. The loops allow up to 192 primary shoots, 17 secondaries per primary and 10 tertiaries per secondary. Foliage is bounded by the tier instance cap. Runtime grows linearly with branch count, sampled occupancy points and emitted vertices and instances, plus the bounded nearby-cell queries used to select attachments. The worker retains one previous shape for reuse.

## Model consumers

The model uses local tree coordinates. `branchPosition(id, t, matrix)` can apply a tree-to-world matrix. `topAnchor`, `basePosition`, `height`, `maximumCrownRadius`, `bounds`, `primaryBranches` and `branchTip(id)` expose the placement and skeleton. `branchAttachments(id, true)` returns candidates for a branch and its descendants.

- For M4, call `crownRadius(y, azimuth)` or `crownSurface(y, azimuth)`. Cylindrical bins store the outer reach of spheres sampled along real shoots. The query interpolates height and azimuth and follows the leaning centerline. Add the desired standoff when constructing a particle ribbon.
- For M6, `candidates('light')` and `candidates('ornament')` return placements with branch ID, position, normal, tangent, height, radius, type, proposed center and clearance. The point lies on the wood envelope. The center moves up for lights or down for hanging ornaments.
- `clearance(position)` returns the local signed clearance to sampled shoot volumes, capped at 0.24 m. The volumes approximate foliage and wood. A decoration consumer should check large fixtures, neighboring ornaments and animated sway with their actual geometry or collision volumes.

The main thread hydrates worker payloads with the same branch and model classes. During a rebuild, the current model remains usable until its replacement is assembled and published.
