// The wardrobe's one picture layout (docs/OUTFITS.md). Every outfit, imported or painted here, is a WEAR_W x WEAR_H picture cut into
// the same rectangles, and dress.ts wraps those round whatever body it is given: a child, a stout smith or a tall knight all
// wear the same picture. Keep in step with tools/outfits/import_outfits.py (outfit.test.ts compares them).

export const WEAR_W = 128;
export const WEAR_H = 256;

export interface WearRect { x: number; y: number; w: number; h: number }

/**
 * body: once round the trunk (front in the middle, the wearer's left at three quarters, the back at both edges, so it tiles
 * sideways); row 0 is the neck, BELT_ROW the waist, the last row the hem of the skirt, however long it is.
 * leg, arm, boot: half way round, the back at the left edge and the front at the right; mirrored on the other half.
 * shoe: from the heel (top row) to the toe, the sole at the left edge and the instep at the right.
 */
export const WEAR_RECTS = {
  body: { x: 0, y: 0, w: 128, h: 160 },
  leg: { x: 0, y: 160, w: 48, h: 96 },
  arm: { x: 48, y: 160, w: 40, h: 96 },
  boot: { x: 88, y: 160, w: 40, h: 32 },
  shoe: { x: 88, y: 192, w: 40, h: 24 },
} as const satisfies Record<string, WearRect>;
export type WearPart = keyof typeof WEAR_RECTS;

/** The waist's row in the body rectangle: the bodice above it, the skirt below. */
export const BELT_ROW = 64;

/** Dyed cloth is painted around this linear brightness; the shader divides it out and multiplies by the dye. */
export const DYE_MEAN = 0.4;

/** What a vertex of a body is part of (MeshBuilder.wear marks it, dress.ts turns the mark into a place in the picture). */
export const WEAR = {
  none: 0, body: 1, over: 2, cloak: 3, arm: 4, armPlate: 5, leg: 6, legPlate: 7, boot: 8, shoe: 9, hood: 10, mailHood: 11, helm: 12, apron: 13, fur: 14,
  /** Coordinates and layer given outright (an imported helmet's own). */
  given: 15,
  bracer: 16,
} as const;
