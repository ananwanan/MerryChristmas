# Quality presets

| Preset | Scale | DPR cap | HDR | Bloom target scale | AO scale / taps | DOF taps | Shadow | HDR MSAA sample budget |
|---|---:|---:|---|---:|---|---:|---|---:|
| Low | 0.75 | 1 | Off | Off | Off | Off | Off | 0 |
| Medium | 1 | 1.5 | Capability dependent | 0.25 | 0.33 / 6 | Off | 1024 PCF | 2 |
| High | 1 | 2 | Capability dependent | 0.325 | 0.50 / 8 | 12 | 2048 PCF | 4 |
| Ultra | 1 | 2 | Capability dependent | 0.50 | 0.67 / 12 | 20 | 4096 PCF | 8 |

The browser negotiates native canvas antialiasing for the direct path. The HDR path picks the largest probed sample count allowed by the preset and can explicitly disable HDR MSAA. Color, depth and post targets use physical pixels once, limited by device DPR, texture/renderbuffer size and max viewport dimensions. Shadow dimensions are capped by texture and renderbuffer limits. The directional moon is the only rig shadow caster.

High is the default. The main panel exposes quality, lighting preset, exposure and depth of field. Advanced rendering contains individual toggles, diagnostic views and focus controls. Preset AO detail follows the table. The Low AO override uses at most one-third resolution and six taps, and the High override enables at least half resolution and eight taps in HDR tiers. DOF is off by default and supported on High and Ultra. Version 1 settings accept fields saved by M1 and M2 and supply defaults for new fields. Restore defaults writes the current defaults. The capture URL uses ephemeral settings.

## Tree settings

| Preset | Branch radial / curve / twig segments | Near needle rings | Target density per weighted m | Instance cap | Snow longitudinal segments | Foliage shadows | Near threshold | Far instance fraction |
|---|---:|---:|---:|---:|---:|---|---:|---:|
| Low | 5 / 5 / 1 | 1 | 65 | 56,000 | 4 | Off | 3.4 m | 92% |
| Medium | 6 / 7 / 2 | 2 | 111 | 110,000 | 5 | On | 4.5 m | 89% |
| High | 8 / 9 / 3 | 3 | 204 | 200,000 | 7 | On | 4.8 m | 87% |
| Ultra | 10 / 11 / 4 | 4 | 295 | 290,000 | 9 | On | 6.1 m | 90% |

Wood sections vary by branch order. The threshold applies to a 4.5 m tree with a 13% hysteresis band in either direction. The submitted trunk and needle counts depend on regional LOD and frustum coverage. Low uses wider blades and a simple foliage material. Medium and distant foliage use the filtered transmission variant. High and Ultra near foliage add footprint-filtered microstructure. Shadow refresh on an LOD transition keeps the active caster geometry consistent with the visible blades.
