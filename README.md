# MerryChristmas

**A Little Magic for the Winter Night.**

A cinematic, real-time 3D Christmas experience featuring procedural Christmas trees, magical GPU particles, snowy winter landscapes, interactive gifts, animated characters, and personalized digital greetings.

## Project status

The default Winter Scene places a decorated fir in a snowy forest clearing. Orbit to see the glass and metal ornaments, follow the fairy lights to the golden star, or click a gift to open it. **Camera view** includes ornament, star, gift and ribbon close-ups. **Rendering settings → Christmas decorations** controls the theme, lights and decoration visibility.

![M6 decorated winter scene rendered on an RTX 4060 Ti](docs/screenshots/m6-overview.png)

Use `?scene=tree` for Tree Only and `?scene=lab` for the Christmas Rendering Lab. See the [M6 implementation and acceptance report](docs/milestones/M6.md), [decoration architecture](docs/architecture/decoration-system.md) and [winter environment architecture](docs/architecture/winter-environment.md).

## Development specification

Read [PROJECT_PROMPT.md](PROJECT_PROMPT.md) for the full development brief, technology selection criteria, artistic direction, rendering requirements, testing and release acceptance criteria.

The current stack is TypeScript, Three.js, WebGL 2, Vite, npm and Playwright.

## Modes

- **Cinema Mode:** a 90-second real-time film in Winter Scene.
- **Explore Mode:** interactive camera, scene exploration and screenshots.
- **Gift Mode:** planned personalized digital Christmas greetings.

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

### Christmas film

Open Winter Scene and select **Play Film** to watch *A Little Magic for the Winter Night*. Use the timeline or the Left and Right arrow keys to seek, Space to pause, Home to return to the start and Escape to exit. The Greeting Card control opens the last frame as a still. See the [M8 milestone](docs/milestones/M8.md) for capture and validation.

Open **Sound** in the top-right corner and select **Enable Sound** to hear the original exploration music, the film score and the winter soundscape. Use the same panel to mute or adjust individual categories and toggle 3D positioning. Volume preferences persist across visits. Browser audio unlock requires a gesture on each visit. See [Christmas Symphony](docs/milestones/M9.md).

### Coco in Winter Scene

Choose a Coco camera from the camera selector to see the public tuxedo cat. The Coco settings contain visibility, autonomous behavior, interaction and fur controls. See [M7 evidence](docs/milestones/M7.md) and the [local private asset workflow](docs/rendering/coco-model.md).
