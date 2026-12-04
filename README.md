# MerryChristmas

**A Little Magic for the Winter Night.**

A cinematic, real-time 3D Christmas experience featuring procedural Christmas trees, magical GPU particles, snowy winter landscapes, interactive gifts, animated characters, and personalized digital greetings.

## Project status

M1 implements Christmas Rendering Lab, a real-time WebGL 2 still life with the M0 gold star, PBR ornaments, shadows and HDR Bloom. Drag or pinch to orbit, use the wheel to zoom, and select **Reset view** to return to the opening composition. **Rendering settings** contains quality, exposure, lighting and optional diagnostics.

![Christmas Rendering Lab, desktop High](docs/screenshots/m1-desktop-high.png)

See the [M1 acceptance report](docs/milestones/M1.md) and [renderer architecture](docs/architecture/rendering-engine.md).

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
