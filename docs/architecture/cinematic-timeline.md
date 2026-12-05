# Cinematic timeline

The film owns a bounded 90-second playhead. Engine passes the same visibility-aware frame delta to the director before rendering. The film uses the unscaled engine delta so explicit playback works with Reduced Motion. Explore simulation retains its own elapsed time. Pause and fixed capture freeze the playhead. All visual tracks sample their continuous values from absolute film time.

Coco uses a direct pose blend with timed look, paw reach and rest. Author additional performances by extending the absolute-time pose input. Avoid accumulated animation state in film tracks because seek can evaluate any frame first.

A future audio adapter can subscribe to `engine.film.timeline.subscribe(listener)`, and unsubscribe on teardown. Each cue carries an ID, time, type, repeat and seek policy. Cues emit on forward crossing once per loop and are suppressed during seek. `film-start` is emitted on playback from the start and `film-end` at the end boundary. An audio transport should align its continuous music playhead with `timeline.time` after seek, pause, resume and rate changes, then use cues for one-shot sounds. The engine clock stops during visibility or context suspension.
