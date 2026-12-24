# Millennia browser engine and interface specification

Base commit 047586d includes the merged Hero, story and combat PR. Keep one browser game and one save format. Use this as the implementation and verification contract.

## Player contract

* Load a saved campaign on its original origin, regenerate its exact continent from seed and options, and retain its hero, chapter, side quests, gear, economy and profile. Preserve the existing IndexedDB keys and legacy generation path. Sites on different origins cannot see one another's saves.
* Keep Knight, Archer and Thief, all four difficulty choices, story and open world, and character-specific progression. Preserve quick taps, queued strikes, combo windows, guard, weapon pose, equipped model, skill keys, companion actions, death penalties and the Hero equipment preview. Keep HUD scale independent of panel scale. Exercise new game, save, reload, continue and panels.
* Input, collision and combat remain synchronous at full game precision. Render only visible work. Keep the deterministic time and event system for distant people, economy and politics. Do not reduce world population, silently drop events, slow the clock to inflate FPS, or make authoritative outcomes depend on the GPU. Separate visual updates from simulation. Prefer scheduled local updates and interpolated movement over simulating every distant NPC at display frequency.

## Engineering plan

1. Establish a production control on a fixed seed. Sample raw display intervals, CPU phases, GPU duration where disjoint timer queries exist, submission counts, triangles, pixels and memory. Compare identical camera paths, settings and saves. Log median, p95 and long frames. Treat software WebGL as a functional and relative test only.
2. Build a dependency-free Rust engine library for bulk numerical operations. Target wasm32 today and keep computations portable to native. Use contiguous typed memory, bounded scratch and one call per batch. Include source, reproducible build and compiled browser module so npm builds do not require a Rust install. Verify against TypeScript on identical inputs, including edge cells and obstacles. Keep the reference implementations available for unsupported hosts. Prefer Rust for terrain generation, spatial searches, navigation, physics and simulation calculations when crossing the boundary pays for itself. Retain object-heavy game rules in TS unless migration improves the measured workload.
3. Move generation off the UI thread for both starts and restores. Transfer typed buffers, restore runtime queries and release workers. Preserve a working fallback on worker or module failure. Avoid retaining duplicate worlds. Prevent unbounded job queues. Reuse existing arrays and spatial structures.
4. Use a shared frame deadline for streaming with bounded starvation recovery. Prioritize near detail. Avoid rebuilding unchanged vegetation, updating invisible layers or redrawing static shadows at display frequency. Limit distant geometry, expensive surface sampling, shadow area and overdraw before sacrificing foreground detail. Keep foliage sway, weather, interiors, characters and equipment, seasonal color and transitions.
5. Ship adaptive rendering with a manual override. Keep text, crosshair and HUD at CSS resolution. Use measured frame time with warmup, hysteresis, bounded steps, reset on visibility and preset changes. Cap physical pixels on high DPI screens. Provide a lightweight laptop preset. Keep WebGL2 support. Adopt a second GPU backend only on demonstrated visual parity and speed benefit on target devices.
6. Use a painterly medieval landscape, distinctive wordmark, sharp ivory type, warm gilt details and blue-black shadow. Title has Continue only for an existing save, New Game and Settings, no subtexts, taglines or footer. No live scene behind menus. Use intentional class imagery, simple selected states and direct controls. Retain mechanical details on demand. Support keyboard, mouse and touch targets, responsive layouts, reduced motion, readable contrast and clear focus. Ensure Back and Escape agree.
7. Carry the same design through loading, HUD, settings, dialogue, inventory, skills, map controls, journal, management and shared components. Use readable light surfaces for long text and dark plates over scenery. Preserve functional explanations, tooltips, notices and bindings. Improve depth, horizon color, grounded silhouettes and lighting without obscuring action cues.
8. Build and run tests, verify fallback and accelerated execution, inspect screenshots on laptop and narrow screens, smoke-test production under a relative base path. Verify PR #1 ancestry and compare the deployed artifact to the tested bundle. Record measurements, regressions, compromises and outstanding hardware checks. Publish from the merged revision.

## Performance acceptance

Track 30 FPS at 1280 × 720 on older integrated hardware, 60 at 1600 × 900 on recent integrated hardware and 60+ at 1920 × 1080 on discrete hardware. Aim for typical main thread work under 6 ms, simulation stalls under 2 ms and laptop memory under 1 GB. Measure warm and cold traversal, busy villages, combat, weather, indoor and map transitions, 1× and fast-forward. Use at least 600 frames for hardware sign-off. Record actual resolution alongside FPS. A missing device or extension leaves its metric unverified. Never equate a software renderer or a short automated sample with device certification.

## Frame budget

Measured on the owner's laptop (Snapdragon X Plus, built-in graphics), at 2304 × 1296, medium.

| | before | after |
|---|---|---|
| Worst village view, full sharpness | 42 ms | 27 to 29 ms |
| The same at the sharpness the game picks by itself | – | about 15 ms |
| Great city | – | 14 to 17 ms |
| Longest pause walking into a village | 500 to 700 ms | 275 ms, once |
| Cold load | 12 s | 9 s |

**What was slow was the graphics chip, not the processor**: 4 to 7 ms a frame of script against 42 ms of drawing. So the work went into the picture: the world is drawn at a sharpness that follows the
frame rate (`src/render/pacing.ts`) while the text stays sharp, cheaper passes (`src/render/post/postFx.ts`), solid surfaces drawn without the test for holes, and every shader compiled
behind the loading screen instead of at first sight (`src/render/warm.ts`).

**Third look (December 24, 2026)**, same laptop, 1887 × 933, medium:

| | median | 95 of 100 under | longest |
|---|---|---|---|
| Storm of a castle, about 300 people | 16.7 ms | 20 ms | 139 to 171 ms, once, as it is set up |
| Galloping 20 s, before | 16.6 ms | 20 ms | 103 ms, 4 to 5 frames over 50 ms |
| Galloping 20 s, after | 16.6 ms | 19.4 ms | 79 ms, 2 frames over 50 ms |
| Arriving in a great city | 16.7 ms | 20.2 ms | 139 ms |
| Throne room of the palace, before (sharpness fixed) | 20.1 ms | 23.7 ms | 27 ms |
| Throne room of the palace, after | 16.6 ms | 18.9 ms | 22 ms |

- Riding changed nearly every kind of plant at once, up to 1.2 MB written into buffers the graphics chip was still drawing from. Now about 3,000 plants are written in a frame, one kind at a time with all its distances together (`src/render/vegetation/`).
- The sharpness only gave way to frames that were *very* late, so a room at a steady 20 ms stayed at 48 a second. Now it also gives way when every frame is a little late (`src/render/pacing.ts`, `tests/render/pacingSteady.test.ts`). The throne room settles at 80% sharpness.
- The simulation takes 0.6 ms a frame in the storm. These are single runs, and they vary a little.

**Rust.** The kernels in `engine/` already do the heavy sums (terrain, long paths, trade). More of it would not raise the frame rate here. A crowd of three hundred already runs at 60, so what is
left for it is the first build of a great city. Building it needs the Rust toolchain.

## Implementation and maintenance

The cold title starts in `src/app/title.ts`. The browser loads settings and asks IndexedDB whether a save exists. The title has no game loop. Entering a campaign fetches the game, session and background generation modules together. The full UI uses the same menu components on return. The game keeps the simulation, actor control and renderer on one thread so input and gameplay actions do not wait for a second authoritative state. Worker threads generate the continent and decode texture layers before transferring their buffers.

The native source is in `engine/src`. The browser ABI in `src/engine/kernels.ts` uses preallocated memory per instance. It accelerates 512² raster transforms, smooth dry terrain meshing, obstacle masks, longer A* routes and daily commodity flows. Pathfinding imports a 16² tile only on first access during a search. Keep the TS implementations for short searches, unsupported tiles and hosts without Wasm. Keep the same direction order, heap comparisons, rounding and terrain seed in both implementations. The terrain task still handles coasts, skirts and ground sampling in TS. Character control, hit resolution and gameplay rules remain in TS. Rendering uses the existing WebGL2 shaders and asset pipeline. There is no WebGPU requirement or native desktop runtime.

The horizon uses a single draw and a block index buffer. Partial coverage retains the per-fragment terrain mask. Other changes include packed crowd geometry, culled settlements and bridge tiles, vegetation upload ranges, shared streaming deadlines, nearby contact shadows, sun and sky caching, and separate texture tiers. Low removes directional shadow maps. Medium caches them between refreshes when the camera is steady. High retains its post-processing. Adaptive mode caps the canvas at 720p, 900p and 1440p respectively and scales it down to 68% on sustained overload. It targets 30 Hz on Low and 60 Hz otherwise. Manual mode uses the fixed preset ratio. Switching the browser's context antialiasing requires re-entering the campaign.

### Build and validation

The release module is checked in so ordinary Node builds and Cloudflare builds need no Rust installation. When changing Rust, install stable Rust and rebuild the asset before committing both files. ImageMagick is only needed to regenerate the smaller texture tiers after changing the CC0 originals.

```sh
npm ci
rustup target add wasm32-unknown-unknown
cargo test --manifest-path engine/Cargo.toml
npm run build:engine
# Optional, when the source textures change
sh tools/surface-tiers.sh
npm run build
npm test -- --maxWorkers=3 --testTimeout=150000
npm run test:engine
MILLENNIA_WASM=1 npm run test:perf
```

Run the benchmark against a production preview. With Playwright installed and its Chromium available, the default run uses a headed browser in a new profile. Set CHROME to a system Chromium path to test installed drivers. Read the reported device string. A software renderer cannot validate laptop FPS.

```sh
npm run preview -- --port 4173
# In a second terminal
QUALITY=low SCENE=orbit npm run bench:browser -- http://localhost:4173/
QUALITY=medium WIDTH=1600 HEIGHT=900 SCENE=walk npm run bench:browser
QUALITY=high WIDTH=1920 HEIGHT=1080 SCENE=map npm run bench:browser
SOFTWARE=1 SCENE=static QUALITY=medium FRAMES=16 npm run bench:browser
```

Orbit, walk and map use regular input or camera controls after the hero introduction. Each samples 600 frames after 30 warmup frames by default. Static uses the paused opening scene, six warmup draws, fixed scale and renderer-only CPU timing for comparison with the old game. The interval includes browser scheduling and GPU backpressure. GPU numbers are sparse, asynchronous estimates and may be absent. The JS heap excludes GPU memory and other processes. For driver sign-off, repeat live traces with the same OS power mode, resolution, seed and browser. Also inspect combat, rain, indoor transitions, a busy market and fast-forward on a saved campaign with `?debug=1`.

## Verification record

The reference is the production build of 047586d, the merge of #1. The comparison build is 901bea6. Chromium used SwiftShader here. The same fresh profile, seed `millennia`, Knight, Story, Medium preset and 1280 × 720 canvas were used for the paused opening view. After six warmup draws the sample contains 16 intervals. The short run is useful for comparing submitted work. It cannot establish sustained frame rates or memory on Intel hardware.

| Measurement | Reference | New build |
|---|---:|---:|
| Decoded JavaScript requested by the title | 4,484,191 B | 151,305 B |
| Last settled draw calls | 317 | 298 |
| Last settled triangles including shadow draws | 1,782,358 | 825,947 |
| Median renderer submission time | 9.05 ms | 7.90 ms |
| 95th percentile submission time | 22.2 ms | 14.0 ms |
| Median interval in software rendering | 3,908 ms | 2,687 ms |
| 95th percentile interval in software rendering | 4,083 ms | 3,361 ms |
| Frames exceeding 50 ms in software | 16 / 16 | 16 / 16 |
| JS heap reported after the sample | 319 MB | 304 MB |
| Single cold campaign start after choosing class | 6.4 s | 6.7 s |

The title requests 96.6% less JS. The image and font bytes are separate. Low and Medium download 1.09 MB and 4.55 MB of surface JPGs respectively, down from the original 15.74 MB. The High tier retains the originals. The reference and new build still have 9,946 buildings in this world. Culling and different detail budgets contribute to the reduction in geometry. The test does not isolate a speedup for any individual language or algorithm.

Startup duration varied across runs. The final single cold start took 0.3 s longer. Worker generation keeps the menu responsive, but transfer, population creation, asset construction and settlement still take time. The measured CPU time also exceeds the 6 ms target in this software environment. Total process memory, 600-frame device traces and the three hardware FPS goals remain unverified.

Both ordinary and compiled test runs passed 2,200 tests with four skipped. The isolated performance suite with Wasm passed 96 tests. Cargo's native search test passed. A same-origin browser upgrade restored the previous Archer save with matching player ID, class, level, seed, 176 settlements and 6,925 strips. Gear, Skills and movement were exercised after restoration. The browser harness also entered live play as a Knight. The suite does not play through every chapter.

Under a relative base path, disabling Workers and returning invalid Wasm exercised the reference engine and canvas texture decoder. The browser entered Open World as a Thief and opened the realm map without page errors. A repeat build matched all 199 files from the tested bundle byte for byte. The two Cloudflare projects use the existing repository integration. Both PR preview checks also failed on the previous Hero branch, whose production builds succeeded. Verify the production checks on the merge commit separately from branch previews.
