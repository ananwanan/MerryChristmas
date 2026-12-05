# Gift packaging

The layout puts flat, tall and broad boxes near the trunk. It uses closed-state bounds for collision rejection and marks the bottom boxes in two stacks as supporting display objects. Their top boxes can open. Other gifts can open, close, or reverse while in motion. The lid, cross bands, folded bows and tapered tails share one animated pivot. The four body walls leave an opening into the box and conceal a warm internal emitter. A bounded gold burst runs on the same elapsed-time clock.

Rolled geometry separate from the wall shape describes each bow. The geometry supplies normals and UVs, with back faces visible through the satin material. Paper uses four shared sRGB canvas textures per tier. Keeping the textures under 256 square pixels and merging the box pieces by material and pivot controls upload and submission cost. The procedural paper includes fine grain, stripes and snowflake motifs.
