# Native PNG export

ScreenshotService requests the current drawing buffer or one of four exact pixel targets. Greeting exports use 1920 × 1080 or 1080 × 1920 according to viewport orientation. Engine.photograph checks context readiness, viewport dimensions, texture and renderbuffer limits and an 8,294,400-pixel budget. WebGL does not report reliable free VRAM.

Renderer temporarily uses physical pixels at ratio one. The engine updates projection aspect, resizes HDR, AO and bloom targets and forces a zero-delta render with normal color output. Orbit integration is skipped. The image is copied synchronously into a detached 2D canvas before the drawing buffer can be discarded. No permanent preserveDrawingBuffer or second renderer is used. A different output aspect changes the visible crop.

A finally block restores projection, quality scaling and post-processing before encoding. A failed HDR allocation is retried at the original size. Actual context loss uses normal asynchronous recovery. The exporter checks the real buffer size and GL error flag and reports failures rather than scaling a smaller image. Users can select a smaller size. Greeting text is drawn from the same public DOM strings. Blob URLs expire after download. The exporter never starts or stops the timeline, audio context or render loop.

The M10 browser test checks PNG header dimensions and injects a readback failure. The physical GPU evidence command downloads all presets and a card, checks headers and verifies that the original canvas size returns after every operation.
