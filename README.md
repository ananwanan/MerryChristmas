# MerryChristmas

**A Little Magic for the Winter Night.**

A cinematic, real-time 3D Christmas experience featuring procedural Christmas trees, magical GPU particles, snowy winter landscapes, interactive gifts, animated characters, and personalized digital greetings.

## Project status

M5 opens on a fir clearing in a snowy conifer forest. Follow the lantern trail to a pine cottage with glowing windows and a drifting chimney plume. A procedural moon, seeded stars and curtains of aurora frame the existing fir and its golden particles. Drag to orbit, pinch or scroll to zoom, and choose **Camera view** for the cottage, forest, path, sky or original tree details. In **Rendering settings**, enable **Show diagnostics** to control the separate environment seed and visibility of each layer.

![M5 Winter Overview rendered on a desktop GPU](docs/screenshots/m5-overview.png)

Use `?scene=tree` for Tree Only and `?scene=lab` for the Christmas Rendering Lab. See the [M5 acceptance report](docs/milestones/M5.md), [matched M4/M5 comparison](docs/screenshots/m5-m4-comparison.png), [animated orbit](docs/screenshots/m5-environment-orbit.webp) and [winter environment architecture](docs/architecture/winter-environment.md).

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

`npm run evidence:m5 -- --gpu-captures` captures the winter world in Microsoft Edge. `npm run perf:m5` uses the production build for the physical GPU matrix, continuous run and graphics recovery. See the [M5 reproduction commands](docs/milestones/M5.md#reproduction).

`npm run evidence:m4 -- --gpu-captures` builds and captures the M4 scene in Microsoft Edge. `npm run perf:m4` samples the physical GPU after a production build. See the [M4 reproduction commands](docs/milestones/M4.md#reproduction) for the matched baseline, soak and resource checks.

`npm run evidence:m3` builds and captures the production scene with Playwright. Add `-- --gpu-captures` for captures in installed Microsoft Edge. After building, `npm run perf:m3` measures physical-GPU performance in Edge and saves the raw results in `.m3-results/`. The corresponding M2 commands remain available for use at the M2 baseline.
