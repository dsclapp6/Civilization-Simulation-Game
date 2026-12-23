// The royal castle (docs/INTERIORS.md §The royal castle): a king's house of stone, thirty-eight metres by thirty-two. One walks in
// under the great window straight into the feasting hall, twelve metres to the wall-plate; through an arch at its far end is the
// throne room. Either side of them lie the wings: the kitchen with its chimneys and the buttery behind it to the west, the
// guardroom and the council chamber to the east, with the royal and guest chambers on the floor above. Round towers stand at the
// corners and a pair of turrets flanks the door. Every room is entered (assets/interiors/{plan,furnish}.ts, kind `palace`).
import type { BuildingDef } from '../../../content/types';
import { F, Layer, shade } from '../../core/builder';
import { chimney, crenelLine, cupola, flagPole, house, roundTower, windowRow, type Ctx, type Opening, type Rect } from '../parts';
import type { RoofMat } from '../roof';
import { castleStone, castleWall } from './defence';

/** The rooms' outer rects, in the building's frame (+z is the front). */
export const PALACE = {
  hall: { x0: -6.6, x1: 6.6, z0: -1.0, z1: 13.8 },
  throne: { x0: -6.6, x1: 6.6, z0: -14.6, z1: -1.0 },
  kitchen: { x0: -16.2, x1: -6.6, z0: -1.0, z1: 8.6 },
  buttery: { x0: -16.2, x1: -6.6, z0: -13.3, z1: -1.0 },
  guard: { x0: 6.6, x1: 16.2, z0: -1.0, z1: 8.6 },
  council: { x0: 6.6, x1: 16.2, z0: -13.3, z1: -1.0 },
} satisfies Record<string, Rect>;

const PLINTH = 0.4;

export function palace(ctx: Ctx, def: BuildingDef): void {
  const { s, level: q, b, lod } = ctx;
  const col = castleStone(ctx), wall = castleWall(ctx);
  const mat: RoofMat = s.id === 'norse' ? 'shingle' : s.id === 'franc' ? 'slate' : s.richRoof === 'thatch' ? 'stoneslate' : s.richRoof;
  const cone: RoofMat = s.id === 'norse' ? 'shingle' : 'slate';
  const HH = q >= 2 ? 13 : 12;
  const g1 = 4.0, g2 = 3.8, kh = 5.8;
  const P = PALACE;
  const big = (side: Opening['side'], u: number, y: number, w: number, h: number, mullions = 2): Opening =>
    ({ side, u, w, h, y, kind: 'big', frame: 'stone', shape: 'pointed', mullions, shutters: false, lit: 1 });
  const row = (side: Opening['side'], L: number, n: number, o: { w: number; h: number; y: number; m?: number; slit?: boolean }): Opening[] =>
    windowRow(side, L, n, { w: o.w, h: o.h, y: o.y, frame: 'stone', shape: o.slit ? 'round' : 'pointed', kind: o.slit ? 'slit' : undefined, mullions: o.m ?? 1, shutters: false, lit: 0.9 } as never);

  // the feasting hall and the throne room behind it, one above the other's roof line
  const hallL = P.hall.z1 - P.hall.z0, thrL = P.throne.z1 - P.throne.z0;
  const pitch = Math.max(50, s.pitch);
  const hall = house(ctx, {
    rect: P.hall, plinthH: PLINTH, role: 'hall',
    storeys: [{ h: HH, wall, frame: 'none', quoins: true, openings: [
      { side: 'pz', u: 0, w: 2.4, h: 3.7, y: 0, kind: 'door', frame: 'stone', shape: 'pointed' },
      big('pz', 0, 5.4, 3.6, 5.2, 3), big('pz', -3.9, 5.6, 1.2, 3.8, 1), big('pz', 3.9, 5.6, 1.2, 3.8, 1),
      // tall windows where the hall stands clear of the wings, a clerestory above their roofs
      big('nx', hallL / 2 - 2.6, 3.4, 1.4, 4.6, 1), big('px', -(hallL / 2 - 2.6), 3.4, 1.4, 4.6, 1),
      ...row('nx', hallL, 5, { w: 1.1, h: 2.3, y: HH - 3.1 }), ...row('px', hallL, 5, { w: 1.1, h: 2.3, y: HH - 3.1 }),
    ] }],
    roof: { type: 'gable', axis: 'z', pitch, mat, ov: 0.3, gov: 0.12, ridge: 'plain' }, parapet: s.crowSteps ? 'crow' : 'coping',
  });
  const throne = house(ctx, {
    rect: P.throne, plinthH: PLINTH, role: 'throne',
    storeys: [{ h: HH - 1.6, wall, frame: 'none', quoins: true, openings: [
      big('nz', -3.4, 4.6, 1.8, 5.0, 2), big('nz', 3.4, 4.6, 1.8, 5.0, 2),
      ...row('nx', thrL, 4, { w: 1.1, h: 1.6, y: HH - 3.6 }), ...row('px', thrL, 4, { w: 1.1, h: 1.6, y: HH - 3.6 }),
    ] }],
    roof: { type: 'gable', axis: 'z', pitch: pitch - 4, mat, ov: 0.3, gov: 0.12, ridge: 'plain' }, parapet: s.crowSteps ? 'crow' : 'coping',
  });

  // the wings, under lead flats behind battlements
  const kL = P.kitchen.z1 - P.kitchen.z0, wL = P.kitchen.x1 - P.kitchen.x0, bL = P.buttery.z1 - P.buttery.z0;
  house(ctx, {
    rect: P.kitchen, plinthH: PLINTH, role: 'kitchen', roof: null,
    storeys: [{ h: kh, wall, frame: 'none', quoins: true, openings: [
      { side: 'pz', u: 2.4, w: 1.3, h: 2.4, y: 0, kind: 'door', frame: 'stone', shape: 'pointed' },
      ...row('pz', wL - 5, 1, { w: 1.1, h: 1.6, y: 2.2 }).map((o) => ({ ...o, u: -1.6 })), ...row('nx', kL, 2, { w: 1.0, h: 1.5, y: 3.4 }),
    ] }],
  });
  const wing = (rect: Rect, role: string, side: 'nx' | 'px', L: number, face?: 'pz' | 'nz'): void => {
    house(ctx, {
      rect, plinthH: PLINTH, role, roof: null,
      storeys: [
        { h: g1, wall, frame: 'none', quoins: true, openings: [...row(side, L, 3, { w: 0.5, h: 1.3, y: 1.5, slit: true }), ...(face ? row(face, wL, 2, { w: 0.6, h: 1.3, y: 1.5, slit: true }) : [])] },
        { h: g2, wall, frame: 'none', quoins: true, openings: [...row(side, L, 3, { w: 1.1, h: 1.7, y: 1.0 }), ...(face ? row(face, wL, 2, { w: 1.1, h: 1.7, y: 1.0 }) : [])] },
      ],
    });
  };
  wing(P.buttery, 'buttery', 'nx', bL, 'nz');
  wing(P.guard, 'guard', 'px', kL, 'pz');
  wing(P.council, 'council', 'px', bL, 'nz');
  const top2 = PLINTH + g1 + g2, topK = PLINTH + kh;
  const flat = (r: Rect, y: number): void => { b.state({ layer: Layer.Wall, flags: F.Snow }, () => b.box(r.x0 + 0.05, y - 0.3, r.z0 + 0.05, r.x1 - 0.05, y, r.z1 - 0.05, { top: 0x7a746c, side: col }, 'b')); };
  flat(P.kitchen, topK); flat(P.buttery, top2); flat(P.guard, top2); flat(P.council, top2);
  const per = 1.5, batt = { thick: 0.5, period: per, merlon: 0.9, phase: 0.3 };
  const alongX = (r: Rect, z: number, y: number): void => { crenelLine(ctx, r.x0, r.x1, z, y, col, batt); };
  const alongZ = (z0: number, z1: number, x: number, y: number): void => {
    // the same battlement down a side: a frame turned a quarter about the middle of the run
    const c = (z0 + z1) / 2, h = (z1 - z0) / 2;
    b.push(); b.translate(x, 0, c); b.rotY(Math.PI / 2);
    crenelLine(ctx, -h, h, 0.25, y, col, batt);
    b.pop();
  };
  alongX(P.kitchen, P.kitchen.z1 + 0.15, topK); alongX(P.guard, P.guard.z1 + 0.15, top2);
  alongX(P.buttery, P.buttery.z0 + 0.35, top2); alongX(P.council, P.council.z0 + 0.35, top2);
  alongZ(P.kitchen.z0, P.kitchen.z1, P.kitchen.x0 + 0.1, topK); alongZ(P.buttery.z0, P.buttery.z1, P.buttery.x0 + 0.1, top2);
  alongZ(P.council.z0, P.guard.z1, P.guard.x1 - 0.1, top2);

  // buttresses: down the hall where it stands clear, between the bays of the wings, at the back
  b.state({ layer: Layer.Wall, flags: F.Snow }, () => {
    for (const sx of [-1, 1]) {
      for (const z of [P.hall.z1 - 1.2, P.hall.z1 - 4.4]) {
        const x = sx * P.hall.x1;
        b.taperBox(Math.min(x, x + sx * 0.8), -0.4, z - 0.4, Math.max(x, x + sx * 0.8), HH * 0.72, z + 0.4, 0.05, 0.02, shade(col, 0.98));
      }
      for (const z of [-10.4, -7.2, -4.0, 2.0, 5.2]) {
        const x = sx * P.guard.x1, h = sx < 0 && z > 0 ? topK * 0.8 : top2 * 0.8;
        b.taperBox(Math.min(x, x + sx * 0.6), -0.4, z - 0.35, Math.max(x, x + sx * 0.6), h, z + 0.35, 0.05, 0.02, shade(col, 0.98));
      }
      const zb = P.throne.z0;
      b.taperBox(sx * 5.4 - 0.45, -0.4, zb - 0.9, sx * 5.4 + 0.45, HH * 0.7, zb, 0.02, 0.05, shade(col, 0.98));
    }
    b.taperBox(-0.45, -0.4, P.throne.z0 - 0.9, 0.45, HH * 0.7, P.throne.z0, 0.02, 0.05, shade(col, 0.98));
  });

  // the towers at the corners, taller at the back; the two turrets either side of the door
  const sides = lod === 0 ? 14 : lod === 1 ? 9 : 6;
  const towers: Array<[number, number, number, number]> = [
    [-16.9, 9.3, 1.95, 11.5], [16.9, 9.3, 1.95, 14.5], [-16.9, -13.85, 1.95, 16], [16.9, -13.85, 1.95, 18.5],
  ];
  for (const [x, z, r, h] of towers) {
    const t = roundTower(ctx, x, z, r, h, col, { batter: 0.1, crenel: q < 2, roof: q >= 2 ? cone : 'none', roofH: 4.4, sides });
    if (lod < 2) flagPole(ctx, x, t - 0.2, z, 2.6, ctx.owner, 'pennant');
  }
  for (const sx of [-1, 1]) {
    const t = roundTower(ctx, sx * 7.0, 14.25, 1.5, HH + 5.5, col, { batter: 0.08, roof: cone, roofH: 4.6, sides });
    if (lod < 2) flagPole(ctx, sx * 7.0, t - 0.3, 14.25, 2.2, ctx.owner, 'pennant');
    // a long banner of the lord's either side of the door
    if (lod < 2) flagPole(ctx, sx * 2.7, 4.6, P.hall.z1 + 0.35, 1.6, ctx.owner);
  }

  // the louvre over the hall, the kitchen's two stacks and the chimneys of the chambers
  cupola(ctx, 0, (P.hall.z0 + P.hall.z1) / 2, hall.roof.topY - 0.5, 1.6, 1.6, s.id === 'norse' ? 'shingle' : 'lead', { open: true });
  ctx.out.smoke.push([0, hall.roof.topY + 2.2, (P.hall.z0 + P.hall.z1) / 2]);
  const brick = shade(col, 0.96);
  chimney(ctx, { x: P.kitchen.x0 - 0.2, z: 2.2, baseY: -0.3, topY: topK + 5.0, w: 1.0, d: 1.8, color: brick, pots: 2, shoulderY: topK * 0.8 });
  chimney(ctx, { x: P.kitchen.x0 - 0.2, z: 5.8, baseY: -0.3, topY: topK + 5.0, w: 1.0, d: 1.6, color: brick, pots: 2, shoulderY: topK * 0.8 });
  chimney(ctx, { x: P.council.x1 + 0.2, z: -5.6, baseY: -0.3, topY: top2 + 3.4, w: 0.9, d: 1.4, color: brick, pots: 2, shoulderY: top2 * 0.8 });
  chimney(ctx, { x: P.guard.x1 + 0.2, z: 3.6, baseY: -0.3, topY: top2 + 3.0, w: 0.9, d: 1.3, color: brick, pots: 1, shoulderY: top2 * 0.8 });
  ctx.out.smoke.push([P.kitchen.x0 - 0.2, topK + 5.6, 2.2], [P.kitchen.x0 - 0.2, topK + 5.6, 5.8], [P.council.x1 + 0.2, top2 + 4.0, -5.6]);
  flagPole(ctx, 0, throne.roof.ridgeY + 0.4, P.throne.z0 + 1.0, 4.4, ctx.owner);
  void def;
}
