# Cinematic lighting

The light string samples a bottom-to-top sequence during the tree reveal. The existing GPU ribbon and sparkle materials receive an absolute-time intensity envelope, and the ribbon reveals progressively along the crown. The star's emissive and flare intensity rise separately. The hero gift lid, warm spill and particle drift are reconstructed from the playhead. In film, changing gift lid progress invalidates the cached shadow and foliage LOD selects a representation from distance alone. Cottage windows, lanterns, aurora, fog and snowfall also sample the current film time.

Lens exposure briefly builds from the winter arrival. The post-processing pipeline uses the sampled camera distance and focus scale, including a restrained pull on the detail shots. Presets that omit Depth of Field still use the same film clock and framing.

Capture screenshots with `npm run evidence:m8`. Use `npm run evidence:m8 -- --gpu-review --video` for Edge hardware screenshots, a real-time WebM and a short animated WebP of the gift reveal. The capture script uses Python and Pillow to assemble the contact sheet, compare pixels and encode the WebP. Run `npm run perf:m8` after building for hardware timings. The local `output/m8` folder contains the recordings, repeat-seek comparison and hardware measurements.
