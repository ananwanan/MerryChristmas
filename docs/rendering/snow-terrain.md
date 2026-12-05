# Snow terrain

The terrain is one indexed, continuous mesh. A nonlinear distribution concentrates vertices within the clearing and relaxes spacing toward the edges. The samples use the same meter-space rolling field, packed trail and snow banks as object placement. Central fir, porch and tree trunks have dedicated foundations or contact mounds. Central vertex normals query the analytic slope and continue smoothly across the entire mesh.

A shared, mipmapped snow relief map drives bump and roughness. Ground UVs are expressed in world-meter scale. Broad color variation, restrained retroreflection, a contact darkening term and the cached moon shadow help the surface respond to the local lights. The packed trail modifies height, color and roughness using the distance to the spline. The lip blends into loose snow and takes on the warm color of the nearby lanterns.

The same sampler builds a 192 × 192 floating-point height texture over a 144 m square. Snowfall reads it using bilinear vertex sampling in the shader. The CPU retains the analytic sampler for grounding decorations and for future character placement.
