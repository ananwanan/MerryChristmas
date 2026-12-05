# Aurora

The shader evaluates the visible curtain from sky azimuth and elevation. Slowly warped waves define the lower edge. Vertical noise strands modulate curtain density and elongate upward to a soft falloff. Fine strands use independent phase offsets, and the color gradually moves from low emerald to faint violet high in each curtain.

Medium renders one curtain and High renders two. Ultra can render a third with the highest aurora detail setting. Low keeps the other sky layers and disables the curtains. Intensity, speed and layer detail are bounded. A branch rejects directions outside the visible belt, and the apparent motion uses the shared scene clock. The effect occupies the sky draw without an extra render target or full-screen volumetric pass.
