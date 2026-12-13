# Development status

See [PROJECT_PROMPT.md](../../PROJECT_PROMPT.md) for scope and acceptance criteria.

| ID | Scope | Status |
|---|---|---|
| M0 | Foundation and technology selection | Local Acceptance Passed, merged to dev |
| M1 | Core renderer | Implementation Complete, Local Acceptance Passed, desktop Hardware Verified, CI Passed |
| M2 | High-quality procedural Christmas tree | Implementation Complete, Local Acceptance Passed, desktop Hardware Verified, CI Passed |
| M3 | Materials, lighting and post-processing | Implementation Complete, Local Acceptance Passed, desktop Hardware Verified, Visual Review Passed, CI Passed |
| M4 | GPU particle systems | Implementation Complete, Local Acceptance Passed, Hardware Verified, Visual Review Passed, [CI Passed](https://github.com/ananwanan/MerryChristmas/actions/runs/47416739783) |
| M5 | Cinematic winter environment | Implementation Complete, Local Acceptance Passed, Visual Review Passed, RTX 4060 Ti Hardware Verified |
| M6 | Christmas decorations | Implemented, visual review and RTX 4060 Ti evidence recorded |
| M7 | Animated tuxedo cat | Merged candidate, M7.1 visual approval pending |
| M8 | Cinematic camera and timeline | Maintainer confirmed mobile verification and visual approval. Post-merge CI passed |
| M9 | Music and sound effects | [Audio candidate and acceptance](M9.md). CI and RTX 4060 Ti soak verified. Maintainer listening approval passed on 2026-12-13 |
| M10 | UI and interaction | [Experience candidate and validation](M10.md). Local 79/79 and foreground RTX verification complete. Maintainer visual review passed on 2026-12-13. Physical mobile and background pacing remain open |
| M11 | Personalized greeting cards | [Implementation and validation](M11.md). Physical mobile and owner review pending |
| M12 | Performance and artistic refinement | Pending |
| M13 | Release | Pending |

## M0 evidence

- The original three desktop, mobile viewport, and unavailable-WebGL tests passed locally and are retained in M1. See the [desktop capture](../screenshots/m0-desktop.png) and [mobile capture](../screenshots/m0-mobile.png).
- [GitHub Actions run #3](https://github.com/ananwanan/MerryChristmas/actions/runs/47351291099) failed at checkout on the M0 merge to dev. The job logged a 64-digit commit and used checkout v4, which initialized a Git repository without selecting SHA-256. The remaining steps never ran. The repository reports SHA-256, and the same commit is available from remote dev and fetchable from a compatible local Git repository.
- M1 pins [checkout v6.0.3](https://github.com/actions/checkout/releases/tag/v6.0.3), which includes upstream SHA-256 initialization support. Workflow triggers, read permissions and npm validation steps are retained. **CI Passed** on the [M1 push run](https://github.com/ananwanan/MerryChristmas/actions/runs/47360674100).
- The original 559.96 kB minified chunk generated a Vite warning. M1 splits Three's WebGL and core bundles into separately cacheable chunks, with the largest at 352.37 kB.

## M1 evidence

[Acceptance report, commands, captures and GPU results](M1.md).

- **Implementation Complete** covers the frame loop, renderer and fallbacks, camera, scenes, lighting and materials, resource ownership, settings, diagnostics, and the Christmas Rendering Lab.
- **Local Acceptance Passed** covers the offline install, TypeScript and Vite build, production preview suite, development reload, and deterministic image capture.
- **Hardware Verified** covers the desktop lab on Edge using the RTX 4060 Ti as reported by WebGL. Mobile hardware performance and non-Chromium engines are **Not Run**.
- **CI Passed** on the [M1 push run](https://github.com/ananwanan/MerryChristmas/actions/runs/47360674100). See [PR #2](https://github.com/ananwanan/MerryChristmas/pull/2) for checks on the integration branch.
- The lab remains available at `?scene=lab` and retains its fixed-time capture entry.

## M2 evidence

[Implementation, local acceptance, visual captures and hardware results](M2.md).

- **Implementation Complete** covers scene registration, seeded branch generation, instanced needle LOD, bark and localized snow, attachment and crown queries, camera presets and worker-managed geometry.
- **Local Acceptance Passed** covers the production build and the 21-test Playwright suite, including the 13 M0/M1 tests. Fixed captures cover the four tiers, portrait framing, two debug overlays and all eight camera presets.
- **Hardware Verified** covers the RTX 4060 Ti with ten 30-second Edge scenarios, including actual 1080p and 1440p High, macro, shadows, orbit and the region/whole-tree comparison. Repeated quality and seed changes returned to stable resource counts. Physical mobile hardware, 4K and long-duration soak are **Not Run**.
- **CI Passed** on [PR #3](https://github.com/ananwanan/MerryChristmas/pull/3) and on the [post-merge dev run](https://github.com/ananwanan/MerryChristmas/actions/runs/47385426356) for `301e260`. The existing workflow and SHA-256-compatible checkout pin are unchanged.

## M3 evidence

[Implementation, local tests, visual comparisons and hardware results](M3.md).

- **Implementation Complete** covers shared PBR surfaces, four lighting presets, winter and studio IBL, cached moon shadows, AO, DOF, restrained bloom, color grading and HDR/direct paths.
- **Local Acceptance Passed** covers the production build and 29 Playwright tests in SwiftShader. Real WebGL context loss, HDR fallback, live DPR changes, scene replacement and on-demand rendering were exercised.
- **Hardware Verified** on the RTX 4060 Ti. The primary 1080p and 1440p High runs reached 147.4 and 146.7 FPS. Resource cycling and context restore returned to the same warmed counts. [GPU measurements](../validation/m3-rtx4060ti.json).
- **Visual Review Passed** for the recorded shots. Extreme snow close-ups retain recognizable clumps, and very fine distant needles can still shimmer. [Same-camera M2/M3 comparison](../screenshots/m3-m2-comparison.png).
- **CI Passed** on the [M3 post-merge dev run](https://github.com/ananwanan/MerryChristmas/actions/runs/47406616184) for `85ab5c1`. Physical mobile devices and non-Chromium engines are **Not Run**.

## M4 evidence

[M4 implementation and acceptance](M4.md).

- **Local Acceptance Passed** with all 37 Playwright tests passing, including the original 29 checks and eight M4 checks.
- **Hardware Verified** on the RTX 4060 Ti with 16 performance cases, alternating GPU scene-pass probes, a 300-second High orbit, five resource cycles and WebGL context restoration. [Raw measurements](../validation/m4-rtx4060ti.json).
- **Visual Review Passed** for the fixed camera captures and full-turn clip. The M3 comparison uses the same seed, camera and renderer settings. [M3/M4 comparison](../screenshots/m4-m3-comparison.png) · [Orbit clip](../screenshots/m4-orbit.webp).
- **CI Passed** for `1f0d2a3` with all 37 tests green. [M4 acceptance CI](https://github.com/ananwanan/MerryChristmas/actions/runs/47416739783).
- Physical mobile devices and non-Chromium engines are **Not Run**.

## M5 evidence

[Implementation, visual review, GPU results and reproduction](M5.md).

- M5 is the default production scene. Tree Only and the lab retain their direct and fixed-time entries.
- Local Playwright acceptance covers 44 checks, including seven M5 tests. Two existing quiet-tree checks use the explicit Tree Only entry.
- [RTX 4060 Ti measurements](../validation/m5-rtx4060ti.json) cover the matched M4 baseline, all four tiers, real 4K, effect pairs, a 300-second orbit, resource cycling and pixel-matched graphics recovery. Physical mobile is **Not Run**.
- [Overview](../screenshots/m5-overview.png) · [Matched M4 comparison](../screenshots/m5-m4-comparison.png) · [Orbit](../screenshots/m5-environment-orbit.webp) · [Feature branch CI](https://github.com/ananwanan/MerryChristmas/actions/workflows/ci.yml?query=branch%3Afeat%2Fm5-winter-world).


## M6 evidence

- The default Winter Scene adds seeded ornaments, fairy lights, a gold topper, procedural gifts and foreground props. [Implementation and verification](M6.md).
- The 11 focused M6 checks passed locally. [Feature PR and current checks](https://github.com/ananwanan/MerryChristmas/pull/8).
- [Matched M5 comparison](../screenshots/m6-m5-comparison.png) · [Orbit](../screenshots/m6-orbit.webp) · [RTX 4060 Ti timings and recovery](../validation/m6-rtx4060ti.json).

## M7 evidence

- M6 baseline passed all 55 local checks. [Coco implementation and acceptance](M7.md).
