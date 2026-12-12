# Experience lifecycle

Application mounts one engine per root. ExperienceController owns the welcome notice, the explore/photo/greeting surface, the freeze flag, panels and the clean-screen overlay. Its mode getter gives graphics recovery and initial loading priority. CinematicDirector remains authoritative for playback. A greeting uses the director at 90 seconds with the transport stopped or paused and the film bar hidden.

| From | Action | Result |
|---|---|---|
| Welcome | Skip or first click | Explore, no implicit audio or fullscreen |
| Explore | Play Film | Director stores the pose, controls stop orbiting, timeline owns the camera |
| Cinema | Exit or Escape | Director stops and restores the saved pose. Dragging out keeps the current view |
| Explore | Greeting Card | Final composition with Save card and Return |
| Explore | Photo Mode | Same camera with optional zero time scale and PNG output |
| Photo or greeting | Back or Escape | Explore with reduced motion reapplied |
| Any | Context loss or hidden document | Independent pause reasons. Context recovery reconfigures the latest settings before resuming |

The M8 film's own Greeting Card action still seeks the timeline to the end for replay. Settings and Help use separate disclosure and dialog state. Photo cannot interrupt a film. Camera presets, exposure and depth of field selected in Photo remain user choices on return.

The engine owns audio, scene graphics, orbit controls and the frame loop. The UI resolves the current engine through a callback. Mount listeners share the application's abort signal. Scene replacement clears overlays, and abort closes Help, removes generated fields and cancels notice expiry. Existing fixed-time capture bypasses welcome and persistent setting writes.
