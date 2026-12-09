# Audio lifecycle

The engine clock owns pause reasons. Start, stop, page visibility, BFCache and graphics context events recompute the audio gate from the complete pause stack. Pausing retires active voices promptly. On recovery the current scene's camera and assets drive the listener and the current cinematic playhead determines the score offset. A restored WebGL context cannot resume sound while a visibility pause remains.

A suspended or interrupted AudioContext releases its playing nodes. A subsequent browser recovery or sound gesture can rebuild the graph from decoded buffers. A failed fetch or unsupported context appears in the sound controls, where an explicit retry can restart failed requests.

A standard fixed-time capture has sound locked throughout. A page opened with both `capture` and `captureAudio` can be explicitly unlocked for recording. Engine captures still hold the audio gate until the live loop resumes. Fast and slow film playback silence all film audio.

AudioEngine unsubscribes from the film, stops and disconnects all voices, aborts requests, disconnects the mixer and closes its owned context on disposal. Decode operations already in progress check the abort signal before publishing buffers. The optional recording stream is connected only when evidence tooling requests it and is released with the audio engine.
