// The camera under the ground: it stays in the rooms with the player (src/render/camera/belowReach.ts).
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { dungeonPlan, sewerPlan } from '../../src/assets/interiors/below';
import type { InteriorPlan } from '../../src/assets/interiors/types';
import { CameraRig } from '../../src/render/camera/cameraRig';
import { reachBelow, solidBelow, type Placed } from '../../src/render/camera/belowReach';

const AT: Placed = { x: 700, y: 32, z: 900, rot: 0.7 };
const world = (x: number, z: number): { x: number; z: number } => { const c = Math.cos(AT.rot), s = Math.sin(AT.rot); return { x: AT.x + x * c + z * s, z: AT.z - x * s + z * c }; };
const local = (x: number, z: number): { x: number; z: number } => { const c = Math.cos(AT.rot), s = Math.sin(AT.rot), dx = x - AT.x, dz = z - AT.z; return { x: dx * c - dz * s, z: dx * s + dz * c }; };

function rigIn(plan: InteriorPlan): CameraRig {
  return new CameraRig(16 / 9, {
    heightAt: () => -900, worldSize: 16000, insideBuilding: () => true, closeWalls: () => true,
    raycastBuildings: (ray, max) => reachBelow(plan, AT, ray.origin, ray.direction, max),
  });
}

describe('the camera under the ground', () => {
  for (const [name, plan] of [['a great dungeon', dungeonPlan(true)], ['a small dungeon', dungeonPlan(false)], ['a sewer', sewerPlan()]] as const) {
    it(`${name}: from every marked place, whichever way he looks, it is in a room and near him`, () => {
      const marks = Object.entries(plan.marks!);
      expect(marks.length).toBeGreaterThan(4);
      for (const [mark, m] of marks) for (let k = 0; k < 8; k++) {
        const rig = rigIn(plan), w = world(m.x, m.z), p = new THREE.Vector3(w.x, AT.y + m.y, w.z);
        if (solidBelow(plan, m.x, m.y + 1.5, m.z)) continue;
        rig.setViewDistance(5.5);
        rig.yaw = (k * Math.PI) / 4;
        for (let i = 0; i < 40; i++) rig.update(1 / 30, p);
        const c = rig.camera.position, l = local(c.x, c.z);
        expect(solidBelow(plan, l.x, c.y - AT.y, l.z), `${mark} ${k}: ${l.x.toFixed(2)}, ${(c.y - AT.y).toFixed(2)}, ${l.z.toFixed(2)}`).toBe(false);
        expect(c.distanceTo(p)).toBeLessThan(7.5);
      }
    });
  }

  it('with his back to a wall the view is from his eyes, and over his shoulder again when there is room', () => {
    const plan = dungeonPlan(true), r = plan.rooms.find((q) => q.x1 - q.x0 > 7 && q.z1 - q.z0 > 3)!, z = (r.z0 + r.z1) / 2;
    const look = (lx: number, yaw: number): { rig: CameraRig; p: THREE.Vector3 } => {
      const rig = rigIn(plan), w = world(lx, z), p = new THREE.Vector3(w.x, AT.y + r.y, w.z);
      rig.setViewDistance(4);
      rig.yaw = yaw + AT.rot;
      for (let i = 0; i < 60; i++) { rig.setEye(p.x, p.y + 1.6, p.z, 1); rig.update(1 / 30, p); }
      return { rig, p };
    };
    // looking along +x, the boom is at -x of him
    const tight = look(r.x0 + 0.35, Math.PI / 2), open = look(r.x1 - 1.2, Math.PI / 2);
    expect(tight.rig.pinned).toBe(true);
    expect(tight.rig.camera.position.distanceTo(new THREE.Vector3(tight.p.x, tight.p.y + 1.6, tight.p.z))).toBeLessThan(0.3);
    expect(open.rig.pinned).toBe(false);
    expect(open.rig.camera.position.distanceTo(open.p)).toBeGreaterThan(2);
    // his own choice of view has not been changed
    expect(tight.rig.getViewDistance()).toBeGreaterThan(0);
  });

  it('walls, vault and rock stop a line; the open length of a room does not', () => {
    const plan = dungeonPlan(true), r = plan.rooms[0], cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2, o = world(cx, cz);
    const from = { x: o.x, y: AT.y + r.y + 1.5, z: o.z };
    const up = reachBelow(plan, AT, from, { x: 0, y: 1, z: 0 }, 6)!;
    expect(up).toBeGreaterThan(0.4);
    expect(up).toBeLessThan(r.ceil - 1.5);
    expect(reachBelow(plan, AT, from, { x: 1, y: 0, z: 0 }, 60)).not.toBeNull();
    expect(reachBelow(plan, AT, from, { x: 1, y: 0, z: 0 }, 0.3)).toBeNull();
  });
});
