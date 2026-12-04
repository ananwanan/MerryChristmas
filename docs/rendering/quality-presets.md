# Quality presets

| Preset | Scale | DPR cap | HDR | Bloom / relative size | Shadow | HDR MSAA sample budget |
|---|---:|---:|---|---|---|---:|
| Low | 0.75 | 1 | Off | Off | Off | 0 |
| Medium | 1 | 1.5 | Capability dependent | On / 0.50 | 1024 PCF | 0 |
| High | 1 | 2 | Capability dependent | On / 0.65 | 2048 PCF | 4 |
| Ultra | 1 | 2 | Capability dependent | On / 1.00 | 4096 PCF | 8 |

Three's UnrealBloomPass applies its own half-size first mip after the listed relative size. The browser negotiates native canvas antialiasing for the direct path. The HDR path picks the largest probed sample count allowed by the preset. Canvas and composer receive physical pixels once, limited by device DPR, texture/renderbuffer size, and max viewport dimensions. Shadow dimensions are capped by texture and renderbuffer limits. Only the directional key casts shadows.

High is the default. Apply settings in the open panel to update quality, post-processing, exposure, Bloom, and key light without navigation. Version 1 settings are validated on read and write. Invalid numbers clamp or revert to defaults, unknown versions revert to defaults, and storage errors leave in-memory settings active. Restore defaults writes the default settings back. The capture URL uses ephemeral settings.
