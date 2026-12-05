# Decoration system

The Winter Scene owns one decoration system. Tree Only and the Rendering Lab keep their dedicated technical views. The system has a tree-local group for ornaments, wiring and topper, and a world-space group for gifts and props. The tree group is mounted below the generated tree so its pose follows the trunk. Environment geometry remains world-space.

DecorationLayout describes ornaments, bulbs, a topper anchor and gifts before allocating WebGL resources. Its independent random streams are keyed by branch or slot. The signature covers the decoration seed, theme and positions. The four tiers consume the same logical placements. Theme affects selected surface colors and bulb colors.

A replacement tree, its decoration system and the particle path are prepared before installing the new tree. Environment changes can rebuild gifts against the new layout. Settings use the version-one format and provide defaults for older saves. Capture mode uses ephemeral settings and can seek both fairy lighting and gift transitions.

The M7 query surface is DecorationSystem.characterInterfaces. It exposes stable IDs, cloned gift boxes, ornament spheres, bulb positions, the terrain height and normal interface, the existing path and the character spawn. A bubbling christmas-gift event carries the ID, greeting, world position and open/close direction. The card supplies content and fold APIs. Camera detail presets target generated placements.
