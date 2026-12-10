# Audio provenance and reproduction

The [asset register](../../assets/audio/LICENSES.md) lists the music, ambience, effects and redistribution terms. The [offline renderer](../../assets/audio/sources/render.py) requires Python, NumPy, SciPy and an FFmpeg binary with libmp3lame. It can discover an FFmpeg binary through imageio-ffmpeg.

From the project root run `python assets/audio/sources/render.py`. This re-creates all MP3s and the [decoded resource measurements](../validation/m9-audio.json). Differences in tool versions can affect the encoded bytes. The application has no runtime dependency on the tools.

The checked-in assets were produced with Python 3.14.7, NumPy 2.5.4, SciPy 1.18.1 and FFmpeg 9.0.2.
