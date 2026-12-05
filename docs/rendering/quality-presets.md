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

## M4 particles

| Tier | Ribbon | Sparkles | Far snow | Mid snow | Near snow | Path samples |
|---|---:|---:|---:|---:|---:|---:|
| Low | 660 | 165 | 950 | 620 | 155 | 129 |
| Medium | 1,250 | 365 | 1,750 | 1,250 | 275 | 257 |
| High | 2,250 | 650 | 3,050 | 2,200 | 420 | 513 |
| Ultra | 3,350 | 960 | 4,350 | 3,300 | 610 | 513 |

Snow density scales each tier's snow counts, with 0.85 as the default. Allocations retain Ultra capacity so preset changes can adjust prefixes without rebuilding particle buffers. Low uses cheaper gusts and simplified streaks. Medium adds crystal shapes and fuller tail segments. High enables the crosswind harmonic and the full trails. Ultra selects a larger share of detailed crystals. High and Ultra apply the billboard lens approximation when scene DOF is enabled. Billboard pixel caps and limited near-layer overlap control overdraw in every tier. Enabled effects share one scene geometry pass. Turning off all batches removes their five draw calls. [Particle shaders](particle-shaders.md).

## M5 winter environment

| Tier | Terrain grid resolution | Forest budget | Forest distance | Close / middle boundaries | Stars | Aurora curtains | Smoke points |
|---|---:|---:|---:|---:|---:|---:|---:|
| Low | 104 | 270 | 58 m | Off / 30 m | 330 | 0 | 12 |
| Medium | 140 | 480 | 82 m | 18 / 39 m | 650 | 1 | 22 |
| High | 188 | 760 | 105 m | 23 / 49 m | 1,000 | 2 | 34 |
| Ultra | 224 | 1,000 | 125 m | 31 / 58 m | 1,350 | 3 | 48 |

Forest thresholds apply to spatial region centers with hysteresis. Active counts vary with camera coverage and the instance budget. Low retains the ground, three forest species, cottage, lantern pools, smoke, moon and starfield. It uses the simplified cabin log profiles and cloth folds, the direct path and two forest LODs. Higher tiers use rounded logs and more detailed roof snow. The static scene is generated with the same layout at all four tiers.

## M6 decorations

| Tier | Ornament capacity | Bulbs | Local light spill | Body segments | Paper resolution | Gift burst |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Low | 34 | 190 | 0 | 12 | 128² | 12 |
| Medium | 42 | 330 | 1 | 16 | 128² | 22 |
| High | 112 | 500 | 2 | 22 | 256² | 34 |
| Ultra | 160 | 660 | 3 | 28 | 256² | 48 |

Actual ornament counts depend on the generated branch attachments. All tiers retain the main gift arrangement, topper and props. Higher tiers increase bevel and ribbon resolution and enable gift shadow casting. The local lights are unshadowed and never follow the camera.

## Coco

Low uses the reduced GLB and plain PBR coat. Medium, High and Ultra support directional coat detail with up to 650, 2,600 and 5,400 near-camera strands respectively. Disabling Coco frees the character rig and unregisters it from selection. [Coco materials](coco-materials.md).
