# Coco animation and navigation

The coat is a single connected marching-cubes surface. Four normalized influence weights blend motion across 25 joints. A hierarchy links the pelvis, two torso segments, neck, head, independently posed ears, four three-joint legs and six tail segments. Eye and lid geometry follow independent gaze pivots under the head.

Procedural animation blends posture, two-link sagittal leg IK, stride, ear twitches, breathing, head aim, blink, gaze and tail motion. Sit and rest use damped transitions. Sleeping lowers the torso onto the cushion with a side roll and closed lids. Waking changes the pose and reaches the forelimbs forward. Paw reach, search, watching and greeting use the same posture layers. The primary contact solve uses sampled terrain height and a stance clearance correction. Tight turns and side-lying contact remain candidates for authored animation refinement.

Autonomous decisions use a seeded stream at 30 Hz. The behavior controller uses dwell times, interaction cooldowns, state-dependent targets and short navigation routes. Navigation uses padded gift AABBs and local obstacle discs. A blocked segment is rerouted using nearby visibility nodes and snow path samples. Movement advances only through cleared positions and heading changes are rate limited.

For snow, the head aims at a nearby descending logical point. Gold attention uses a point sampled from the actual crown ribbon path, with a short approach when the near corridor is clear. Both target paths avoid GPU readback. The snow target approximates local motion and does not identify an individual rendered flake. Replay uses bounded 600-second windows for long capture timelines.
