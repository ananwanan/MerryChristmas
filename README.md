# MerryChristmas

**A Little Magic for the Winter Night.**

A cinematic, real-time 3D Christmas experience featuring procedural Christmas trees, magical GPU particles, snowy winter landscapes, interactive gifts, animated characters, and personalized digital greetings.

## Project status

M4 opens on a seeded procedural fir encircled by crown-following golden light, drifting stardust and layered winter snowfall. It combines instanced needles, textured bark and localized snow with HDR reflections, ambient occlusion and optional depth of field. Drag to orbit, pinch or scroll to zoom, and use **Camera view** for eight overview and close-up presets. **Rendering settings** exposes four quality tiers, four lighting presets, particle controls and advanced diagnostics. To generate a new tree, set the seed, crown style or snow coverage and select **Regenerate tree**.

![Winter Night, desktop High](docs/screenshots/m4-tree-three-quarter.png)

Christmas Rendering Lab offers a material and lighting review at `?scene=lab`. See the [M4 particle milestone](docs/milestones/M4.md), [M4 before-and-after view](docs/screenshots/m4-m3-comparison.png), [M3 acceptance report](docs/milestones/M3.md), [M2 implementation and evidence](docs/milestones/M2.md) and [procedural tree architecture](docs/architecture/procedural-tree.md).

## Development specification

Read [PROJECT_PROMPT.md](PROJECT_PROMPT.md) for the full development brief, technology selection criteria, artistic direction, rendering requirements, testing and release acceptance criteria.

The current stack is TypeScript, Three.js, WebGL 2, Vite, npm and Playwright.

## Planned modes

- **Cinema Mode:** a 60–90 second real-time cinematic journey.
- **Explore Mode:** interactive camera, scene exploration and screenshots.
- **Gift Mode:** personalized digital Christmas greetings and interactive gifts.

## Roadmap

M0–M1: project foundation and renderer; M2–M3: procedural tree, materials and lighting; M4–M6: particles, winter world and decorations; M7–M8: cat character and cinematic camera; M9–M11: audio, interaction and personalization; M12–M13: optimization and release.

See the development specification for individual milestone acceptance criteria.

The license and third-party asset licensing will be finalized during development. Personal greeting configurations must remain separate from the public distribution.

## Local development

Requirements: Node.js 24, npm and a browser with WebGL 2. Run these commands from the repository root:

```sh
npm ci
npm run dev
```

Open the URL printed by Vite. For the production build and browser checks:

```sh
npx playwright install chromium
npm run build
npm test
npm run preview
```

The build writes static files to `dist/`. See [milestone evidence](docs/milestones/STATUS.md) and the [technology selection](docs/architecture/technology-selection.md).

`npm run evidence:m4 -- --gpu-captures` builds and captures the M4 scene in Microsoft Edge. `npm run perf:m4` samples the physical GPU after a production build. See the [M4 reproduction commands](docs/milestones/M4.md#reproduction) for the matched baseline, soak and resource checks.

`npm run evidence:m3` builds and captures the production scene with Playwright. Add `-- --gpu-captures` for captures in installed Microsoft Edge. After building, `npm run perf:m3` measures physical-GPU performance in Edge and saves the raw results in `.m3-results/`. The corresponding M2 commands remain available for use at the M2 baseline.
