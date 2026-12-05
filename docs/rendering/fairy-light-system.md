# Fairy light system

The installation follows the sampled crown surface and blends toward nearby light attachments. Height and azimuth vary along the strand. A swept tube connects the mounting points, and the lens and socket use separate instanced draws. No light bulb casts a real-time shadow. The current budget uses zero to three stationary unshadowed point lights to illuminate nearby needles. Light spill can be toggled independently.

The bulb material evaluates phase, elapsed time, intensity and strand position in the fragment shader. Static, Gentle Breathing, Twinkle, Wave and Lighting Sequence share one program. Sequence takes a normalized time-independent progress parameter through setLightingSequence. The application freezes elapsed time in reduced-motion mode. Standard material output preserves IBL compatibility, fog, occlusion by opaque geometry and the scene output transform.
