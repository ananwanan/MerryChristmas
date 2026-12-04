# Quality presets

| Preset | Scale | DPR cap | HDR | Bloom / relative size | Shadow | HDR MSAA sample budget |
|---|---:|---:|---|---|---|---:|
| Low | 0.75 | 1 | Off | Off | Off | 0 |
| Medium | 1 | 1.5 | Capability dependent | On / 0.50 | 1024 PCF | 0 |
| High | 1 | 2 | Capability dependent | On / 0.65 | 2048 PCF | 4 |
| Ultra | 1 | 2 | Capability dependent | On / 1.00 | 4096 PCF | 8 |

Three's UnrealBloomPass applies its own half-size first mip after the listed relative size. The browser negotiates native canvas antialiasing for the direct path. The HDR path picks the largest probed sample count allowed by the preset. Canvas and composer receive physical pixels once, limited by device DPR, texture/renderbuffer size, and max viewport dimensions. Shadow dimensions are capped by texture and renderbuffer limits. Only the directional key casts shadows.

High is the default. Apply settings in the open panel to update quality, post-processing, exposure, Bloom, and key light without navigation. Version 1 settings are validated on read and write. Invalid numbers clamp or revert to defaults, unknown versions revert to defaults, and storage errors leave in-memory settings active. Restore defaults writes the default settings back. The capture URL uses ephemeral settings.

## Tree settings

| Preset | Branch radial / curve / twig segments | Near needle rings | Target density per weighted m | Instance cap | Snow longitudinal segments | Foliage shadows | Near threshold | Far instance fraction |
|---|---:|---:|---:|---:|---:|---|---:|---:|
| Low | 5 / 5 / 1 | 1 | 65 | 56,000 | 4 | Off | 3.4 m | 92% |
| Medium | 6 / 7 / 2 | 2 | 111 | 110,000 | 5 | On | 4.5 m | 89% |
| High | 8 / 9 / 3 | 3 | 204 | 200,000 | 7 | On | 4.8 m | 87% |
| Ultra | 10 / 11 / 4 | 4 | 295 | 290,000 | 9 | On | 6.1 m | 90% |

Wood sections vary by branch order. The threshold applies to a 4.5 m tree before hysteresis. The count cap applies to generated instances, while the submitted count depends on regional LOD and frustum coverage. Low uses wider blades to retain coverage at reduced density. The Shadows checkbox disables both caster and receiver work using the existing renderer and light configuration.
