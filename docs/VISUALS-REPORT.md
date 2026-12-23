# Visuals overhaul: report (2026-12-11)

These changes affect visuals only. The simulation, saves and gameplay are untouched, and no npm dependencies were added.
Side-by-side before/after images are in `docs/visuals/compare/`; the raw frames are in `before/` and `after/`.

## What changed

- **Photo-scanned surface detail.** 24 CC0 textures from Poly Haven are in `public/textures/surface/`, credited in
  `CREDITS.md` there. Each file's checksum was verified, and ambient occlusion is baked into the colour maps. They are
  loaded as one texture array by `src/assets/core/surfaceTextures.ts`, at 256 px on low, 512 on medium and 1024 on high.
  - The shader multiplies the authored vertex colour by the photo's normalised brightness and adds its normal map, so
    the art keeps its palette and gains grain.
  - The detail fades out between 70 m and 190 m.
- **Buildings, props and interiors.** `src/assets/core/surfaceClass.ts` picks a surface for each face from its colour
  and construction layer: thatch, slate, clay tiles, plaster, timber, planks, stone, brick, ashlar or metal. Each face is
  mapped in its own plane, so straw and tiles run down the roof.
- **Terrain.** Grass, forest litter, stony soil, sand, field soil and snow use planar mapping; rock uses triplanar
  mapping. **Roads**: cobbles, or dirt mixed with ruts. **Fields**: soil with furrows, or grass.
- **Plants.** Bark on trunks and leaf-litter grain on canopies.
- **Characters.**
  - People: pale garments get woven linen and dark dyed ones wool twill. Leather, steel and gold, wood, and hair
    strands each have their own detail. Bare skin stays smooth.
  - Animals and horses: a new `MAT.fur` tag marks their coats, which get fine fur strands. Fleece and manes get longer
    strands.
  - Only the photo's brightness is used, so every dye keeps its colour.
- **Sky reflections** (`src/render/sky/skyEnvironment.ts`). A small prefiltered map of the current sky is rebuilt every
  4 s and given only to physically based materials (buildings, people, props). It is never set as `scene.environment`:
  in three 0.186 that would also tint the Lambert terrain and plants. Off on the low preset.
- **Interface type.** EB Garamond for text and Cinzel for titles, both under the SIL Open Font License and self-hosted
  in `public/fonts/`.

## The pixel look (2026-12-22)

Settings → **Pixel textures** (on by default) swaps the photos for procedurally painted 32 × 32 pixel tiles of the same 24
surfaces (`src/assets/core/pixelSurfaces.ts`), with nearest-neighbour magnification and a warmer daylight grade
(`gradePixelLook`). The photos above remain the other look and load only when it is chosen. See `docs/OVERHAUL-NOTES.md`.

## Checks

- `npx tsc --noEmit` passes.
- `npx vitest run`: 239 test files and 2,138 tests pass, 4 skipped. This ran before the last character and sky
  changes, which were type-checked but not re-run through the suite.
- The game and the gallery load with no console errors.

## Not done, and why

- **Downloaded 3D models.** Poly Haven models are very dense (a single boulder is about 120k triangles). The game's
  buildings and props are merged procedural meshes with construction and damage stages, so swapping in scanned meshes
  would break those states and the frame budget. Scanned textures give the realism without that cost.
- **Water** still uses its existing shader.
- **Distant mountains** still look flat grey beyond the 190 m fade.
