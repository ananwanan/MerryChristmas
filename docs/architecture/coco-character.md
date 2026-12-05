# Coco character architecture

`ChristmasTreeScene` creates Coco alongside the winter environment. The actor and cushion are world-space objects. `CocoNavigation` reads the environment layout and the actual `DecorationSystem.characterInterfaces` gift bounds and spawn coordinates. The public asset uses an original implicit surface exported as GLB. Sculpted or licensed art can replace it through the same runtime rig. This keeps asset provenance auditable and asset build tools outside the browser dependency graph.

The character owns a model request and a resource manager per installed rig. A superseded fetch is aborted. Parsed objects from a late request are released when its owner has changed. Turning Coco off releases meshes and the interactive registration. Context loss releases graphics, then reconstruction uses the retained state, transform, director mode and cooldowns. The cushion and skinned model share the character lifecycle. The animated character uses a local soft contact shadow and preserves the scene's existing static shadow cache.

The environment registers one lightweight selection proxy. Gift and Coco selection compare hit depth in the same ray. A successful cat click emits the bubbling `christmas-coco` greeting event. The app forwards existing `christmas-gift` opening events to the character. The actor does not send gift toggle commands.

## Director interface

Access `ChristmasTreeScene.coco` for `setDirectorMode`, `setEnabled`, `setTarget`, `setLookTarget`, `requestBehavior`, `seek`, `getWorldPosition` and `getFocusPosition`. The camera presets stage Coco around the cushion. A tracking shot can use the live head world position. Leaving director mode resumes autonomous state transitions. The actor also exposes `behavior` and `purr` events through its `events` target for future audio integration.

`window.renderLab.capture(seconds)` replays the seeded behavior in capture mode. In director mode it samples the selected pose at the given age. The scene's existing time scale implements pause and reduced motion.
