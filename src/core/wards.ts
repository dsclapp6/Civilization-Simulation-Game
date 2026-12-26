// The two rings of a great castle (WorldGenOptions.concentric; docs/WAR.md §Walls within walls): a low outer wall with its own gatehouse,
// the barbican, and the high inner wall close behind it. Pure; no imports but types.

/**
 * The gate of the inner ward among a castle's gatehouses, or -1 when the castle has one ring. Only the outer gate is fought over:
 * the garrison comes and goes between the wards through the inner one, which stands open unless a lord has it locked.
 */
export function innerWardGate(kind: string, x: number, z: number, gates: ReadonlyArray<{ id: number; x: number; z: number }>): number {
  if (kind !== 'castle' || gates.length < 2) return -1;
  let best = -1, near = Infinity;
  for (const g of gates) {
    const d = Math.hypot(g.x - x, g.z - z);
    if (d < near) { near = d; best = g.id; }
  }
  // two rings only when another gatehouse stands square before this one, a ward's width off (a castle may have two gates in one ring)
  const inn = gates.find((g) => g.id === best)!, l = near || 1, ux = (inn.x - x) / l, uz = (inn.z - z) / l;
  return gates.some((g) => { if (g === inn) return false; const out = (g.x - inn.x) * ux + (g.z - inn.z) * uz, off = Math.abs((g.z - inn.z) * ux - (g.x - inn.x) * uz); return out > 10 && out < 19 && off < 4; }) ? best : -1;
}
