# Camera paths

ChristmasNight defines shots as ordered references to the scene camera profile. The profile resolves foreground anchors for the current generated tree and decoration layout. A camera path uses Catmull–Rom with arc-length sampling and eased endpoints. The target has its own curve, so the camera can reframe while moving. Close shots use small local camera moves with a focus pull toward their subject.

The opening uses one long sweep across two chapters. The detail sequence uses deliberate short dips to black at cuts. The gift reveal and finale have their own paths. Camera paths are cached per profile and aspect. Each path starts with the scene's terrain and cottage constraints at its anchors. The presets use portrait-dependent distances so landmarks can remain in view on narrower screens.

For another shot, pick anchors in its scene profile, add an interval, test it at desktop and portrait aspect ratios, then sample intermediate frames for clearance. The unit test checks finite camera and focus values over the full runtime. Visual evidence covers the major subjects.
