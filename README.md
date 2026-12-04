# MerryChristmas

**A Little Magic for the Winter Night.**

A cinematic, real-time 3D Christmas experience featuring procedural Christmas trees, magical GPU particles, snowy winter landscapes, interactive gifts, animated characters, and personalized digital greetings.

## Project status

M2 opens on a seeded, procedural fir with a three-level branch skeleton, instanced needles and localized snow. Drag to orbit, pinch or scroll to zoom, and use **Camera view** for eight overview and close-up presets. **Rendering settings** contains quality, lighting and diagnostics. To generate a new tree, set the seed, crown style or snow coverage and select **Regenerate tree**.

![Procedural fir, desktop High](docs/screenshots/m2-tree-three-quarter.png)

Christmas Rendering Lab remains available at `?scene=lab`. See the [M2 implementation and evidence](docs/milestones/M2.md), [procedural tree architecture](docs/architecture/procedural-tree.md) and [M1 acceptance report](docs/milestones/M1.md).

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

`npm run evidence:m2` captures the production tree with Playwright. `npm run perf:m2` measures the production preview in installed Microsoft Edge and records its WebGL renderer and drawing buffer dimensions.
