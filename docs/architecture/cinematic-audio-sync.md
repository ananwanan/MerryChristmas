# Cinematic audio synchronization

CinematicTimeline is authoritative. The music has a single 90-second buffer and uses a new source at the current timeline offset after restart, resume, seek, loop wrap or a runtime correction. Sources fade on replacement. Returning to Explore continues the exploration track from its previously stored loop position.

At 1×, the transport compares the elapsed AudioContext clock plus the source's offset with the visual playhead. A discrepancy above 42 ms schedules a replacement at the visual position. The debug panel displays the internal difference and the diagnostics include a maximum observation and correction count. This measures scheduling clocks. Physical screen-to-speaker latency depends on the browser and hardware and requires an external measurement.

The adapter subscribes to the existing forward Cue notices. Start and end are handled by the score transport. The six story events use short authored effects and the same event semantics as the visual timeline. Seeks do not dispatch intermediate cues. The final card retains a quiet winter bed after the score ends.
