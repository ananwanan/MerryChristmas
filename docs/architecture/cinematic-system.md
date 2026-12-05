# Cinematic system

Winter Scene offers an explicit Play Film entry point. Engine invokes CinematicDirector before drawing through the existing FrameLoop. The director samples the current camera profile and feeds typed scene overrides into the existing Winter Scene. Tree Only and Rendering Lab use the exploration camera.

CameraManager owns the single perspective camera. While the director is active, OrbitControls is disabled. Exit restores the previous exploration camera. Dragging during the film returns camera ownership at the current framing, subject to exploration constraints. Scene changes release the director before freeing scene resources. Visibility and WebGL pauses use the engine pause stack.

Director overrides live on the scene for the duration of film mode. Scene regeneration and context recovery retain the director and rebuild the active sample against the new scene profile. A disabled or unavailable Coco uses a gift and clearing composition during the character chapter.

Use `window.renderLab.film` in capture mode to play, pause, seek, capture, capture a chapter by index, or inspect the current camera, focus and narrative state. Use the existing renderLab settings and tree options for quality and seed, and set viewport dimensions through the browser. Set optional greeting text for the current session with `film.greeting(title, subtitle)`.

To author another film, define its chapter boundaries, representative capture times and cues, then implement its camera paths and absolute-time scene sampler beside Christmas Night. Wire the new sampler into CinematicDirector and set the timeline length to match. Reuse the engine and UI entry points and use the capture tooling to review the sequence at both aspect ratios.
