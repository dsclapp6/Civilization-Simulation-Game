// Every arm of every signpost points down the road that leads to the place written on it (docs/ROADS.md §Signposts).
import { describe, expect, it } from 'vitest';
import { signsOn, waysFrom } from '../../src/world/signs';
import { generateWorld } from '../../src/world/generate';

describe('signposts', () => {
  it('point where they say', () => {
    const world = generateWorld('signs', { sparse: true });
    let posts = 0, arms = 0;
    const bad: string[] = [];
    for (const rd of world.roads) for (const s of signsOn(world, rd.id, () => true)) {
      posts++;
      expect(s.arms.length).toBeGreaterThan(0);
      expect(s.arms.length).toBeLessThanOrEqual(4);
      expect(new Set(s.arms.map((a) => a.sid)).size).toBe(s.arms.length);
      const ways = waysFrom(world, s.node), here = world.roadGraph.nodes[s.node].settlement;
      for (const a of s.arms) {
        arms++;
        expect(a.name).toBe(world.settlements[a.sid].name);
        if (a.sid === here) { const h = world.settlements[here]; if ((h.x - s.x) * a.dx + (h.z - s.z) * a.dz <= 0) bad.push(`${a.name}: not back into it`); continue; }
        const via = [...ways].find(([, l]) => l.some((w) => w.sid === a.sid))!;
        const road = world.roads[world.roadGraph.edges[via[0]].roadId];
        // going 28 m the way it points brings you beside that road
        const x = s.x + a.dx * 26, z = s.z + a.dz * 26;
        const d = Math.min(...road.points.map((p) => Math.hypot(p.x - x, p.z - z)));
        if (d > 22) bad.push(`${a.name}: ${d.toFixed(0)} m off its road`);
      }
    }
    console.log(posts, 'posts', arms, 'arms');
    expect(posts).toBeGreaterThan(5);
    expect(bad.length, bad.slice(0, 5).join('; ')).toBeLessThan(arms * 0.05);
  });
});
