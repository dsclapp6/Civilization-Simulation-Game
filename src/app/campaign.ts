// Riding with the host (the ruler's seat: "Plan an attack"; or the scenario "The march on the castle"). While the player
// is one of the men of an army ordered against a place:
//   on the march — the days pass on the road (a wait that ends at nightfall or at the walls); the player goes with the host;
//   at nightfall short of the enemy — the host halts and makes camp: tents, fires, the men sitting round them, the player
//     among them; sleep (Z) or wait, and at first light the camp is struck and the march goes on;
//   before the walls — by day the storm goes in at once; by night the host camps before the walls and storms at dawn. The
//     player stands in the line before the gate when it begins (the military module's battle is fought round him), and
//     the tactical view (C, src/ui/panels/battle.ts) sets the companies to their tasks;
//   the siege — a storm that goes ill need not be the end of it: the host falls back to a camp out of bowshot and keeps the
//     place shut in. It loses heart with the days and with every storm and sortie beaten; storm again, go in after its lord
//     alone, or wait for the keys. Hosts gathered from several places camp each under its own banner (docs/WAR.md).
// Saved in state.ext['campaign'].
import { innerWardGate } from '../core/wards';
import type { ZoneApi } from '../agents/types';
import { daylight, toDate } from '../core/time';
import { BUILDINGS } from '../content/types';
import type { WorldPropView } from '../core/view';
import type { ActionOption, ActionProvider } from '../sim/actions';
import { seasoned, soldiersAt } from '../sim/hero/campaign';
import { drained } from '../sim/hero/inside';
import type { HeroRuntime } from '../sim/hero';
import { militaryContext } from '../sim/military';
import type { MilitaryRuntime } from '../sim/military/types';
import type { MusterPlan } from '../sim/military/war';
import type { Simulation } from '../sim/sim';
import { NONE, fullName, type BuildingState, type PersonId } from '../sim/state';
import type { PlayerApi } from '../player/types';

export const CAMPAIGN_KEY = 'campaign';

export type CampaignPhase = 'march' | 'camp' | 'before' | 'storm' | 'siege' | 'field' | 'done';

interface CampaignSave {
  v: 1;
  army: number;
  target: number;
  phase: CampaignPhase;
  /** The camp: its centre, its tents (temporary buildings) and fires. */
  camp?: { x: number; z: number; tents: number[]; fires: Array<{ x: number; z: number }>; banners?: Array<{ x: number; z: number; yaw: number }> };
  /** The day the storm went in (to tell when it is over). */
  stormDay?: number;
  /** The siege: the men the host had when the storm went in, the last day word was given, the last night they came out. */
  had?: number;
  /** Those within when it went in, and the heart they had. */
  within?: number;
  heart?: number;
  word?: number;
  sortie?: number;
  /** An army of theirs stands in the way in the open: it is fought before the host goes on. */
  foe?: number;
  /** The commander has looked at the walls and made up his mind (once). */
  looked?: boolean;
  /** The contingents have come in (they march in once). */
  gathered?: boolean;
}

const NIGHT_FROM = 19.5;
/** The camp before the walls stands this far (m) behind the ground the host draws up on: well out of bowshot, and a short walk. */
const CAMP_BACK = 64;
/** Nearer than this (m) to the line at first light and he walks to it with the rest. */
const NEAR_CAMP = 260;
/** The last of the road, walked with the host when it comes up by day (m). */
const ROAD_LAST = 48;
/** Chance a night that the besieged come out against the camp, and how many. */
const SORTIE_CHANCE = 0.4, SORTIE_MEN = 8;
/** Share of the host a lord will lose before he listens to a knight who begs him to fall back. */
const HARD_HIT = 0.15;
/** A host beaten off with this much of itself left keeps the siege; with less it goes home. */
const STAY_MEN = 24, STAY_SHARE = 0.5;

export class CampaignMode {
  private sitting: PersonId[] = [];
  private reissue = 0;
  private propVer = 0;
  /** Contingents still on their way into the camp. */
  private coming: Array<{ at: number; name: string; men: PersonId[]; n: number; x: number; z: number; from: { x: number; z: number } }> = [];
  private campT = 0;
  private readonly props: WorldPropView[] = [];

  /** Set by the session: the camera looks the way he faces (he has been set down somewhere). */
  placed?: () => void;

  constructor(private readonly sim: Simulation, private readonly zone: ZoneApi, private readonly player: PlayerApi) {
    // camp fires join the world's props (the economy's feed stays as it was)
    const view = this.sim.view as unknown as { sources: { worldProps?: () => readonly WorldPropView[]; worldPropsVersion?: () => number } };
    const prevList = view.sources.worldProps, prevVer = view.sources.worldPropsVersion;
    this.sim.view.setSource('worldProps', () => {
      const base = prevList ? prevList() : [];
      return this.props.length ? [...base, ...this.props] : base;
    });
    this.sim.view.setSource('worldPropsVersion', () => (prevVer ? prevVer() : 0) * 1000 + this.propVer);
    this.rebuildProps();
    this.mil()?.onMeet?.((army, foe) => {
      const c = this.save();
      if (!c || c.army !== army || (c.phase !== 'march' && c.phase !== 'camp')) return false;
      c.foe = foe;
      this.sim.state.touchExt(CAMPAIGN_KEY);
      return true;
    });
    const s = this.save();
    if (s?.phase === 'field') s.phase = 'march';
    if (s?.phase === 'storm' && this.mil()?.takeUp?.(s.army)) { s.phase = 'before'; this.again = 1.5; }
  }

  private save(): CampaignSave | null { return (this.sim.state.ext[CAMPAIGN_KEY] as CampaignSave | undefined) ?? null; }
  private mil(): MilitaryRuntime | undefined { return this.sim.services.military as MilitaryRuntime | undefined; }
  get phase(): CampaignPhase | null { const s = this.save(); return s && s.phase !== 'done' ? s.phase : null; }
  /** Are the companies the player's to place (a hero in his lord's host fights in it and orders nobody about)? */
  private leads(): boolean {
    const st = this.sim.state;
    return !st.run.hero || militaryContext(this.sim).army(this.army)?.commander === st.run.playerId;
  }
  get army(): number { return this.save()?.army ?? 0; }
  get target(): number { return this.save()?.target ?? -1; }

  /** Seconds until a storm that was under way when the game was put away is gone at again (0: there is none). */
  private again = 0;

  /** The player rides with this army against this place (it has its orders already). */
  begin(army: number, target: number): void {
    this.sim.state.ext[CAMPAIGN_KEY] = { v: 1, army, target, phase: 'march' } satisfies CampaignSave;
    this.sim.state.touchExt(CAMPAIGN_KEY);
    const where = this.sim.world.settlements[target]?.name ?? 'the enemy';
    this.say(`The host marches on ${where}. The days pass on the road; if night falls first, we make camp.`);
    this.marchOn();
  }

  private say(text: string, kind: 'info' | 'danger' | 'gain' | 'warn' = 'info'): void {
    this.sim.events.emit('notify', { kind, text, person: this.sim.state.run.playerId });
  }

  private hour(): number { return (this.sim.absDay % 1) * 24; }
  /** Dark still? First light is the hour the sleeper wakes (core/time daylight): a camp that lay abed longer would sleep the day through. */
  private night(): boolean {
    const h = this.hour();
    return h >= NIGHT_FROM || h < daylight(toDate(this.sim.absDay).season).sunrise * 24 - 0.02;
  }

  /** The host on the road: the time passes until nightfall or the walls. */
  private marchOn(): void {
    const s = this.save();
    if (!s) return;
    const M = militaryContext(this.sim);
    const reached = (): boolean => {
      const a = M.army(s.army);
      if (!a) return true;
      const t = this.sim.world.settlements[s.target];
      // arrived: at the walls (besieging, fighting) or close by; still mustering is not arriving
      return a.task === 'siege' || a.task === 'battle' || (!!t && Math.hypot(a.x - t.x, a.z - t.z) < 160);
    };
    if (reached()) { this.arrive(); return; }
    // the hours pass on the road until nightfall or about when the walls come in sight, whichever is first (a set time:
    // the clock always stops at one, where a test is looked at only between the hours' work); then we look again
    const now = this.sim.absDay;
    const day = Math.floor(now);
    const nightfall = (now % 1) * 24 < NIGHT_FROM ? day + NIGHT_FROM / 24 : day + 1 + NIGHT_FROM / 24;
    const a = M.army(s.army);
    const t = this.sim.world.settlements[s.target];
    const left = a && t ? Math.max(0, Math.hypot(a.x - t.x, a.z - t.z) - 150) : 0;
    const eta = now + Math.max(1 / 24, left / 700);
    const until = Math.min(nightfall, eta);
    this.sim.dispatch({ type: 'waitUntil', until: { test: () => this.sim.absDay >= until - 1e-6 || this.save()?.foe !== undefined, label: 'On the march…', maxDays: 3 } });
  }

  /** Every frame: follow the host, camp at night, strike camp at dawn, storm before the walls. */
  update(dt: number): void {
    const s = this.save();
    if (!s || s.phase === 'done') return;
    const M = militaryContext(this.sim);
    const a = M.army(s.army);
    const pid = this.sim.state.run.playerId;
    if (s.phase === 'siege' && !M.sieges.recOf(s.target)) {
      // the ring is open: they gave up, or the host did
      const won = !!a && M.realm.holderOf(s.target) === a.house;
      this.end(won ? `The gates of ${this.sim.world.settlements[s.target]?.name} stand open, and its keys are in your hands. It is ours!` : 'The siege is over.');
      return;
    }
    if (!a || !a.men.includes(pid)) { this.end(a ? 'You have left the host.' : 'The host is no more.'); return; }
    if (this.sim.clock.skip) return;
    this.reissue -= dt;
    switch (s.phase) {
      case 'field': {
        if (this.mil()?.battles().some((b) => b.playerPresent) || this.sim.absDay - (s.stormDay ?? 0) <= 0.01) return;
        const foe = s.foe === undefined ? undefined : M.army(s.foe);
        s.foe = undefined;
        if (a.intent === 'return' || a.task === 'battle' || a.men.length < 6) { this.end('The field is lost. What is left of the host goes home.'); return; }
        void foe;
        s.phase = 'march';
        this.sim.state.touchExt(CAMPAIGN_KEY);
        this.mil()?.order(s.army, { kind: 'attack', settlement: s.target });
        this.say(`The field is ours! Those who are left of them run for ${this.sim.world.settlements[s.target]?.name ?? 'their walls'}. The host goes on after them.`, 'gain');
        this.pause = 6;
        return;
      }
      case 'march': {
        if (this.pause > 0) { this.pause -= dt; return; }
        if (s.foe !== undefined && !this.night()) { this.meet(s, a); return; }
        const t = this.sim.world.settlements[s.target];
        const near = !!t && Math.hypot(a.x - t.x, a.z - t.z) < 160;
        if (a.task === 'siege' || a.task === 'battle' || near) { this.arrive(); return; }
        // night on the road: camp; within sight of the walls the camp is before them, and the storm goes in at dawn
        if (this.night()) { this.makeCamp(a.x, a.z, !!t && Math.hypot(a.x - t.x, a.z - t.z) < 800); return; }
        this.marchOn();
        return;
      }
      case 'camp': case 'before':
        if (this.again > 0) { if ((this.again -= dt) <= 0) this.goAgain(); return; }
        if (!this.night()) { this.strikeCamp(); return; }
        this.campLife(dt);
        return;
      case 'siege': this.campLife(dt); this.besiege(s, a); return;
      case 'storm': {
        const battle = this.mil()?.battles().find((b) => b.playerPresent);
        if (!battle && this.sim.absDay - (s.stormDay ?? 0) > 0.02) {
          const fallen = this.mil()?.siegeAt(s.target) === null && M.realm.holderOf(s.target) === a.house;
          // beaten off, but not broken: the host falls back to a camp and keeps the place shut in
          if (!fallen && a.men.length >= Math.max(STAY_MEN, (s.had ?? 0) * STAY_SHARE) && this.fallBack(true).ok) return;
          this.end(fallen ? `${this.sim.world.settlements[s.target]?.name} is ours!` : 'The storm is over.');
          return;
        }
        return;
      }
    }
  }

  /** At the walls: storm now by day, or camp before them and storm at dawn. */
  private arrive(): void {
    const s = this.save();
    if (!s) return;
    const M = militaryContext(this.sim);
    const a = M.army(s.army);
    if (!a) return;
    if (this.night()) { this.makeCamp(a.x, a.z, true); return; }
    if (this.tooStrong(s)) return;
    this.storm();
  }

  /** The lord looks at the walls: more within than he can hope to beat, and he sits down before them instead of storming. True if he does. */
  private tooStrong(s: CampaignSave): boolean {
    if (s.looked || this.leads()) return false;
    s.looked = true;
    const hope = this.mil()?.hopeAgainst?.(s.army, s.target) ?? 1;
    if (hope > 0.42) return false;
    s.phase = 'before';
    return this.fallBack(true, 'Your lord counts the spears on the walls and shakes his head: there are too many to storm.').ok;
  }

  private pause = 0;
  /** An army of theirs stands in the open before the host: the two draw up, and it is fought out (docs/WAR.md §In the field). */
  private meet(s: CampaignSave, a: NonNullable<ReturnType<ReturnType<typeof militaryContext>['army']>>): void {
    const d = s.foe === undefined ? undefined : militaryContext(this.sim).army(s.foe);
    const t = this.sim.world.settlements[s.target];
    if (!d || !t || d.engaged || d.intent === 'return') { s.foe = undefined; this.mil()?.order(s.army, { kind: 'attack', settlement: s.target }); return; }
    // they stand on the ground they chose; the host comes up the road and draws up a bowshot off, on its own side of it
    let ux = a.x - d.x, uz = a.z - d.z, l = Math.hypot(ux, uz);
    if (l < 20) { ux = d.x - t.x; uz = d.z - t.z; l = Math.hypot(ux, uz) || 1; }
    ux /= l; uz /= l;
    const x = d.x + ux * 35, z = d.z + uz * 35;
    a.x = a.px = x + ux * 20; a.z = a.pz = z + uz * 20;
    this.setDown(x, z, Math.atan2(-ux, -uz));
    s.phase = 'field';
    s.stormDay = this.sim.absDay;
    this.sim.state.touchExt(CAMPAIGN_KEY);
    const r = this.mil()?.fieldBattle?.(s.army, d.id);
    if (!r?.ok) { s.foe = undefined; s.phase = 'march'; return; }
    this.say(`They have come out of ${t.name} to meet us: ${d.men.length} of them, drawn up across the road. The host forms its line!`, 'danger');
  }

  /** How much stands in the way between a gate and ground `d` metres out from it: water first, then houses (0 = an open road and a field). */
  private inTheWay(houses: ReadonlyArray<{ x: number; z: number }>, gx: number, gz: number, ux: number, uz: number, d: number): number {
    const w = this.sim.world;
    const wet = (x: number, z: number): boolean => { const s = w.waterSurfaceAt(x, z); return s !== null && s !== undefined && s >= w.heightAt(x, z) - 0.05; };
    let n = 0;
    for (let k = 6; k <= d; k += 4) if (wet(gx + ux * k, gz + uz * k)) n += 10;
    for (const [back, side] of [[0, 8], [0, -8], [8, 0], [8, 8], [8, -8]]) if (wet(gx + ux * (d + back) - uz * side, gz + uz * (d + back) + ux * side)) n += 4;
    for (const b of houses) {
      const along = (b.x - gx) * ux + (b.z - gz) * uz, side = Math.abs((b.x - gx) * -uz + (b.z - gz) * ux);
      if (along > 4 && along < d + 16 && side < (along > d - 8 ? 15 : 8)) n++;
    }
    return n;
  }

  /** Where a host coming from `a` draws up against a place: the gate it will go at, the way out from it, and the middle of the line. */
  private lineBefore(t: { id: number; x: number; z: number; walls?: unknown; gates?: ReadonlyArray<{ x: number; z: number }> }, a: { x: number; z: number }): { gate: { x: number; z: number }; ux: number; uz: number; reach: number; at: { x: number; z: number } } {
    // the line forms before the gate (or before the walls, on the side the host came from)
    // (a city has several gatehouses, and its castle one of its own within: only those in the town's wall are stormed)
    const every = (this.sim.state.buildingsAt.get(t.id) ?? []).filter((b) => b.kind === 'gatehouse'), ward = innerWardGate(this.sim.world.settlements[t.id]?.kind ?? '', t.x, t.z, every);
    const all = every.filter((b) => b.id !== ward);
    const outer = all.filter((b) => (t.gates ?? []).some((g) => Math.hypot(g.x - b.x, g.z - b.z) < 20));
    const byNear = (p: { x: number; z: number }, q: { x: number; z: number }): number => Math.hypot(p.x - a.x, p.z - a.z) - Math.hypot(q.x - a.x, q.z - a.z);
    const houses0 = (outer.length ? outer : all).sort(byNear);
    const gate = houses0.length > 0;
    // (a walled town with no gatehouse is entered where its road goes in: one of its open gates)
    const gates: Array<{ x: number; z: number }> = gate ? houses0 : t.walls ? [...(t.gates ?? [])].sort(byNear) : [];
    const from = gates[0] ?? { x: t.x, z: t.z };
    let mouth = from, reach = 66;
    let dx = a.x - from.x, dz = a.z - from.z;
    if (gates.length) {
      // a bowshot out, or as near as it must be for the way between to be open: a host does not form up in the river, nor with
      // a house between it and the gate. Of two ways as good, the nearer gate, and the longer run at it.
      const houses = (this.sim.state.buildingsAt.get(t.id) ?? []).filter((b) => b.kind !== 'wall' && b.kind !== 'palisade' && b.kind !== 'tower' && b.kind !== 'gatehouse');
      let least = Infinity;
      for (const g of gates) {
        const ox = g.x - t.x, oz = g.z - t.z;
        for (const [x, z] of gate && houses0.length === 1 ? [[a.x - g.x, a.z - g.z], [ox, oz]] : [[ox, oz]]) {
          const l = Math.hypot(x, z) || 1;
          for (const d of [66, 56, 46, 38, 30]) {
            const v = this.inTheWay(houses, g.x, g.z, x / l, z / l, d);
            if (v < least) { least = v; mouth = g; reach = d; dx = x; dz = z; }
          }
        }
      }
    }
    if (Math.hypot(dx, dz) < 1) { dx = 0; dz = 1; }
    const d = Math.hypot(dx, dz);
    const ux = dx / d, uz = dz / d;
    return { gate: mouth, ux, uz, reach, at: { x: mouth.x + ux * reach, z: mouth.z + uz * reach } };
  }

  /** `again`: a storm taken up where it was left (he stands before the gate at once). Else the host comes out of its camp, or up the road, to the line. */
  private storm(again = false): void {
    const s = this.save();
    if (!s) return;
    const M = militaryContext(this.sim);
    const a = M.army(s.army);
    const t = this.sim.world.settlements[s.target];
    if (!a || !t) return;
    // the host draws up a bowshot before the gate
    const L = this.lineBefore(t, s.camp ?? a), at = L.at, me = this.player.body();
    a.x = L.gate.x + L.ux * (L.reach + 44); a.z = L.gate.z + L.uz * (L.reach + 44); a.px = a.x; a.pz = a.z;
    let muster: MusterPlan | undefined;
    if (again) this.setDown(at.x, at.z, Math.atan2(-L.ux, -L.uz));
    else if (s.camp && me && Math.hypot(me.x - at.x, me.z - at.z) < NEAR_CAMP) muster = { line: at, from: { x: s.camp.x, z: s.camp.z } };
    else {
      // up the road with the host, or too far from its camp to have heard the call: he comes up with it, the last stretch on his own feet
      const from = { x: at.x + L.ux * ROAD_LAST, z: at.z + L.uz * ROAD_LAST };
      this.setDown(from.x + L.uz * 5, from.z - L.ux * 5, Math.atan2(-L.ux, -L.uz));
      muster = { line: at, from, march: true };
    }
    s.phase = 'storm';
    s.stormDay = this.sim.absDay;
    s.had = a.men.length;
    s.within = this.mil()?.assaultPlan?.(s.army)?.defenders ?? 0;
    s.heart = M.sieges.recOf(s.target)?.morale ?? 0.75;
    this.sim.state.touchExt(CAMPAIGN_KEY);
    const r = this.mil()?.stormNow?.(s.army, muster);
    if (!r?.ok) { this.end(`The storm could not go in: ${r?.reason ?? ''}`); return; }
    if (!muster || !this.sim.services.combat?.mustering?.()) this.say(`The trumpets sound: the host goes against the walls of ${t.name}!${this.leads() ? ' (The tactical view, C, shows the companies and their tasks.)' : ' Go in with them.'}`, 'danger');
    else this.say(`${muster.march ? 'The host comes up before' : 'To arms! The host forms up before'} ${t.name}. Your place is in the front rank: go to the mark.${this.leads() ? ' The tactical view (C) shows the companies.' : ''}`, 'info');
  }

  private setDown(x: number, z: number, yaw: number): void { this.player.placeAt(x, z, yaw); this.placed?.(); }

  // ---- the camp ----

  /** Beaten off, he goes back to the camp on his own feet, if he is outside the walls and it is not far. */
  private walksBack(t: { x: number; z: number; radius: number }, me: { x: number; z: number }, camp: { x: number; z: number } | undefined): boolean {
    return !!camp && Math.hypot(me.x - camp.x, me.z - camp.z) < NEAR_CAMP && Math.hypot(me.x - t.x, me.z - t.z) > t.radius * 0.9;
  }

  private makeCamp(x: number, z: number, beforeWalls: boolean, siege = false, walks = false): void {
    const s = this.save();
    if (!s) return;
    const st = this.sim.state;
    // before the walls the camp stands behind the ground the host will draw up on, a bowshot and more out: they walk to the line from it
    const t1 = this.sim.world.settlements[s.target];
    if (beforeWalls && t1) { const g = this.campGround(t1, { x, z }); x = g.x; z = g.z; }
    if (!siege) this.mil()?.order(s.army, { kind: 'hold' });
    const near = this.sim.world.nearestSettlement(x, z);
    // on dry, open ground: no tent in the stream or against a house (the whole camp moves up to 60 m for it)
    const w = this.sim.world;
    const houses = [...(st.buildingsAt.get(near.id) ?? [])];
    const open = (px: number, pz: number, r: number): boolean => {
      for (let k = 0; k <= 8; k++) {
        const q = (k / 8) * Math.PI * 2, ox = k ? px + Math.cos(q) * r : px, oz = k ? pz + Math.sin(q) * r : pz;
        const s0 = w.waterSurfaceAt(ox, oz);
        if (s0 !== null && s0 !== undefined && s0 >= w.heightAt(ox, oz) - 0.05) return false;
      }
      return !houses.some((b) => Math.hypot(b.x - px, b.z - pz) < r + 5);
    };
    if (!open(x, z, 21)) {
      search: for (let d = 10; d <= 60; d += 10) for (let k = 0; k < 12; k++) {
        const q = (k / 12) * Math.PI * 2;
        if (open(x + Math.cos(q) * d, z + Math.sin(q) * d, 21)) { x += Math.cos(q) * d; z += Math.sin(q) * d; break search; }
      }
    }
    const tents: number[] = [];
    const fires: Array<{ x: number; z: number }> = [];
    const pitch = (tx: number, tz: number, rot: number): void => {
      if (!open(tx, tz, 2.6)) return;
      const id = st.nextBuildingId++;
      const b: BuildingState = {
        id, plot: -1, kind: 'tent', level: 2, settlement: near.id, construction: 1, damage: 0, onFire: false, owner: NONE, household: NONE,
        occupied: false, x: tx, z: tz, rot, culture: near.culture, seed: id,
      };
      st.buildings.set(id, b);
      (st.buildingsAt.get(near.id) ?? st.buildingsAt.set(near.id, []).get(near.id)!).push(b);
      st.touchBuilding(b);
      tents.push(id);
    };
    // a ring of tents round three fires, the commander's tent at the head
    for (let i = 0; i < 9; i++) {
      const ang = (i / 9) * Math.PI * 2;
      const r = i === 0 ? 0 : 15 + (i % 2) * 4;
      const tx = x + Math.cos(ang) * r, tz = z + Math.sin(ang) * r;
      if (i === 0) continue; // the middle stays open for the fires
      pitch(tx, tz, -ang + Math.PI / 2);
    }
    for (let i = 0; i < 3; i++) { const ang = (i / 3) * Math.PI * 2 + 0.5; fires.push({ x: x + Math.cos(ang) * 6, z: z + Math.sin(ang) * 6 }); }
    // men gathered from several places camp each by themselves, round their own fire under their own banner
    const groups = beforeWalls ? this.contingents(s.army) : [];
    const banners: Array<{ x: number; z: number; yaw: number }> = [];
    const taken: Array<{ x: number; z: number }> = [];
    const spots = groups.map((g, i) => {
      const t0 = this.sim.world.settlements[s.target];
      const back = t0 ? Math.atan2(z - t0.z, x - t0.x) : 0;
      const want = back + (i - (groups.length - 1) / 2) * 0.85;
      let ang = want, far = 40;
      find: for (const off of [0, 0.3, -0.3, 0.6, -0.6, 1, -1, 1.5, -1.5, 2.1, -2.1, 2.8]) for (const d of [40, 48, 34]) {
        const px = x + Math.cos(want + off) * d, pz = z + Math.sin(want + off) * d;
        if (open(px, pz, 11) && !taken.some((q) => Math.hypot(q.x - px, q.z - pz) < 26)) { ang = want + off; far = d; break find; }
      }
      const cx = x + Math.cos(ang) * far, cz = z + Math.sin(ang) * far;
      taken.push({ x: cx, z: cz });
      for (let k = 0; k < 4; k++) { const q = ang + (k - 1.5) * 0.75; pitch(cx + Math.cos(q) * 9, cz + Math.sin(q) * 9, -q + Math.PI / 2); }
      fires.push({ x: cx, z: cz });
      banners.push({ x: cx - Math.cos(ang) * 4.5, z: cz - Math.sin(ang) * 4.5, yaw: Math.atan2(-Math.cos(ang), -Math.sin(ang)) });
      return { ...g, x: cx, z: cz, from: { x: cx + Math.cos(ang) * 55, z: cz + Math.sin(ang) * 55 } };
    });
    s.camp = { x, z, tents, fires, banners };
    s.phase = siege ? 'siege' : beforeWalls ? 'before' : 'camp';
    this.sim.state.touchExt(CAMPAIGN_KEY);
    this.rebuildProps();
    // the men round the fires; the player among them by the first fire
    const a = militaryContext(this.sim).army(s.army);
    const pid = st.run.playerId;
    const apart = new Set(spots.flatMap((g) => g.men));
    this.sitting = (a?.men ?? []).filter((id) => id !== pid && !apart.has(id)).slice(0, spots.length ? 14 : 24);
    this.sitting.forEach((id, i) => {
      const f = fires[i % 3];
      const ang = (i / Math.ceil(this.sitting.length / 3)) * Math.PI * 2 + i;
      const sx = f.x + Math.cos(ang) * 2.4, sz = f.z + Math.sin(ang) * 2.4;
      this.zone.summon?.(id, sx, sz, Math.atan2(f.x - sx, f.z - sz));
      this.zone.command(id, { kind: 'perform', anim: 'sit', seconds: 30 });
    });
    // the first time they come in one after another, with their banner before them; later they are simply there
    this.coming = [];
    this.campT = 0;
    spots.forEach((g, i) => {
      if (s.gathered) { this.seat(g.men, g.x, g.z); return; }
      this.coming.push({ at: 5 + i * 7, name: this.sim.world.settlements[g.sid]?.name ?? 'the hills', men: g.men, n: g.n, x: g.x, z: g.z, from: g.from });
    });
    if (spots.length) s.gathered = true;
    const f0 = fires[0];
    if (!walks) this.player.placeAt(f0.x + 3, f0.z, -Math.PI / 2);
    const t = this.sim.world.settlements[s.target];
    if (siege) return;
    this.say(beforeWalls
      ? `Night has fallen before the walls of ${t?.name ?? 'the enemy'}. The host camps out of bowshot; we storm at first light. Sleep (Z) to wait for the dawn${this.leads() ? '; the tactical view (C) sets the companies' : ''}.`
      : `Night falls before we reach ${t?.name ?? 'the enemy'}: the host makes camp and sleeps; at first light we march on.`, 'info');
    // riding with the host (H1): a night on the road is slept through — the days pass with the march; only the camp before the walls
    // is the player's to take over (the tactical view, sleep to the dawn)
    if (!beforeWalls) this.sim.dispatch({ type: 'sleep' });
  }

  /** The men of the host by the place they come from, when they come from more than one: the bigger parties, a handful of each seen. */
  private contingents(armyId: number): Array<{ sid: number; men: PersonId[]; n: number }> {
    const st = this.sim.state;
    const a = militaryContext(this.sim).army(armyId);
    const by = new Map<number, PersonId[]>();
    for (const id of a?.men ?? []) {
      const p = st.persons.get(id);
      if (p && !p.death && id !== st.run.playerId && p.settlement >= 0) (by.get(p.settlement) ?? by.set(p.settlement, []).get(p.settlement)!).push(id);
    }
    const all = [...by].filter(([, m]) => m.length >= 4).sort((p, q) => q[1].length - p[1].length || p[0] - q[0]);
    // the first is the lord's own: they have the middle of the camp
    return all.length < 2 ? [] : all.slice(1, 5).map(([sid, m]) => ({ sid, men: m.slice(0, 7), n: m.length }));
  }

  private seat(men: readonly PersonId[], x: number, z: number): void {
    men.forEach((id, i) => {
      const ang = (i / men.length) * Math.PI * 2;
      const sx = x + Math.cos(ang) * 2.4, sz = z + Math.sin(ang) * 2.4;
      this.zone.summon?.(id, sx, sz, Math.atan2(x - sx, z - sz));
      this.zone.command(id, { kind: 'perform', anim: 'sit', seconds: 30 });
      this.sitting.push(id);
    });
  }

  /** The camp from hour to hour: the parties coming in, the men at their fires. */
  private campLife(dt: number): void {
    this.campT += dt;
    for (const c of [...this.coming]) {
      if (this.campT < c.at) continue;
      if (c.n > 0) {
        // in a file, out of the dark
        this.say(`The men of ${c.name} have come in: ${c.n} spears.`);
        c.n = 0;
        c.men.forEach((id, i) => {
          const l = Math.hypot(c.x - c.from.x, c.z - c.from.z) || 1;
          const ux = (c.x - c.from.x) / l, uz = (c.z - c.from.z) / l;
          const ang = (i / c.men.length) * Math.PI * 2;
          this.zone.summon?.(id, c.from.x - ux * i * 1.6 - uz * (i % 2), c.from.z - uz * i * 1.6 + ux * (i % 2), Math.atan2(ux, uz), i === 0 ? { main: 'banner' } : undefined);
          this.zone.command(id, { kind: 'goto', x: c.x + Math.cos(ang) * 2.4, z: c.z + Math.sin(ang) * 2.4 });
        });
      }
      if (this.campT < c.at + 50) continue;
      this.coming.splice(this.coming.indexOf(c), 1);
      this.sitting.push(...c.men);
      this.reissue = 0;
    }
    if (this.reissue > 0) return;
    this.reissue = 20;
    const combat = this.sim.services.combat;
    for (const id of this.sitting) if (!combat?.isFighting(id)) this.zone.command(id, { kind: 'perform', anim: 'sit', seconds: 30 });
  }

  /** Days before the walls: word each morning of how the place holds, and now and then by night they come out. */
  private besiege(s: CampaignSave, a: NonNullable<ReturnType<ReturnType<typeof militaryContext>['army']>>): void {
    const M = militaryContext(this.sim);
    const rec = M.sieges.recOf(s.target);
    if (!rec || !s.camp) return;
    const day = Math.floor(this.sim.absDay), hour = this.hour();
    const name = this.sim.world.settlements[s.target]?.name ?? 'the place';
    if (s.word === undefined) { s.word = day; s.sortie = day - 1; }
    if (day > s.word && hour > 6) {
      s.word = day;
      this.sim.state.touchExt(CAMPAIGN_KEY);
      this.say(rec.morale > 0.6 ? `${name} holds out. They jeer from the walls.` : rec.morale > 0.4 ? `${name} holds, but nobody shouts from the walls this morning.`
        : rec.morale > 0.22 ? `A man let himself down the wall of ${name} in the night. He says they quarrel over the bread.` : `They are near the end in ${name}: a day or two will bring the keys.`);
    }
    const combat = this.sim.services.combat;
    const me = this.player.body();
    if (!combat || !me || !(hour > 21.5 || hour < 3) || s.sortie === day || Math.hypot(me.x - s.camp.x, me.z - s.camp.z) > 60) return;
    s.sortie = day;
    this.sim.state.touchExt(CAMPAIGN_KEY);
    if (rec.morale < 0.3 || this.sim.rng('campaign.sortie').next() > SORTIE_CHANCE) return;
    const out = soldiersAt(this.sim, s.target).filter((p) => !combat.isFighting(p.id) && !M.armyOfPerson.has(p.id)).slice(0, SORTIE_MEN).map((p) => p.id);
    if (out.length < 4) return;
    const ours = [this.sim.state.run.playerId, ...this.sitting.filter((id) => !combat.isFighting(id)).slice(0, SORTIE_MEN)];
    const t = this.sim.world.settlements[s.target]!;
    const l = Math.hypot(t.x - s.camp.x, t.z - s.camp.z) || 1;
    const id = combat.engage([{ faction: `house:${a.house}`, people: ours }, { faction: `house:${M.realm.holderOf(s.target)}`, people: out }],
      { at: { x: s.camp.x + ((t.x - s.camp.x) / l) * 14, z: s.camp.z + ((t.z - s.camp.z) / l) * 14 }, reason: 'sortie', yieldAllowed: true });
    if (!id) return;
    this.say(`To arms! They have come out of ${name} in the dark, against the camp!`, 'danger');
    const off = combat.onFightEnded((r) => {
      if (r.id !== id) return;
      off();
      const still = M.sieges.recOf(s.target);
      const left = out.filter((q) => { const p = this.sim.state.persons.get(q); return !!p && !p.death && !p.flags.captive && p.health.hp > 0.4; }).length;
      if (still) still.morale = Math.max(0.05, still.morale - 0.16 * (1 - left / out.length));
      if (left < out.length / 2) this.say('They are driven back to their gate, and fewer than came out.', 'gain');
      M.touch();
    });
  }

  /** Dry, open, fairly level ground for a camp out of bowshot, on the side the player stands. */
  private campGround(t: { x: number; z: number; radius: number; id: number; walls?: unknown; gates?: ReadonlyArray<{ x: number; z: number }> }, near: { x: number; z: number }): { x: number; z: number } {
    const w = this.sim.world;
    const L = this.lineBefore(t, near), base = Math.atan2(L.ux, L.uz), g = L.gate;
    const houses = this.sim.state.buildingsAt.get(t.id) ?? [];
    const off = L.reach + CAMP_BACK;
    let best = { x: g.x + Math.sin(base) * off, z: g.z + Math.cos(base) * off }, least = Infinity;
    for (const turn of [0, 0.2, -0.2, 0.4, -0.4, 0.7, -0.7, 1.1, -1.1]) for (const far of [0, 20, 45, 80]) {
      const r = off + far;
      const x = g.x + Math.sin(base + turn) * r, z = g.z + Math.cos(base + turn) * r;
      const y = w.heightAt(x, z);
      let v = Math.abs(turn) * 4 + far * 0.05;
      for (let k = 0; k < 8; k++) for (const q of [12, 26]) {
        const px = x + Math.cos(k * 0.785) * q, pz = z + Math.sin(k * 0.785) * q;
        const water = w.waterSurfaceAt(px, pz), h = w.heightAt(px, pz);
        if (water !== null && water !== undefined && water > h - 0.05) v += 12;
        v += Math.max(0, Math.abs(h - y) - 1.5) * 0.8;
      }
      for (const b of houses) if (Math.hypot(b.x - x, b.z - z) < 34) v += 6;
      if (v < least) { least = v; best = { x, z }; }
    }
    return best;
  }

  /**
   * Fall back out of bowshot and keep the siege (docs/WAR.md §Falling back to the camp). A hero in his lord's host can only beg him to:
   * he listens when the storm has cost him dear, or to a knight of name.
   */
  fallBack(beaten = false, word = ''): { ok: boolean; reason?: string } {
    const s = this.save();
    if (!s || (s.phase !== 'storm' && s.phase !== 'before')) return { ok: false, reason: 'We are not before the walls' };
    const M = militaryContext(this.sim);
    const a = M.army(s.army), t = this.sim.world.settlements[s.target];
    if (!a || !t) return { ok: false, reason: 'No such army' };
    if (!beaten && !this.leads()) {
      const hero = this.sim.services.hero as HeroRuntime | undefined;
      const up = a.men.filter((id) => { const p = this.sim.state.persons.get(id); return !!p && !p.death && p.health.hp > 0.35; }).length;
      if (up > (s.had ?? a.men.length) * (1 - HARD_HIT) && (hero?.save()?.renown ?? 0) < 60) return { ok: false, reason: 'Your lord will not hear of it: the host is whole yet.' };
    }
    const r = this.mil()?.fallBack?.(s.army, { settlement: s.target, ...(s.phase === 'storm' ? { had: s.within, heart: s.heart } : {}) }) ?? { ok: false, reason: 'No such army' };
    const old = s.camp;
    this.clearCamp();
    if (!M.sieges.recOf(s.target)) {
      if (M.realm.holderOf(s.target) === a.house) this.end(`${t.name} has had enough: the gates are opened. It is ours!`);
      else this.end(r.reason ?? 'The host is broken, and goes home.');
      return { ok: true };
    }
    const me = this.player.body();
    this.makeCamp(old?.x ?? a.x, old?.z ?? a.z, true, true, !!me && this.walksBack(t, me, old));
    s.word = undefined;
    this.sim.state.touchExt(CAMPAIGN_KEY);
    const lost = (r as { lost?: number }).lost ?? 0;
    this.say(`${word ? `${word} ` : beaten ? 'The storm is beaten off. ' : ''}The host falls back out of bowshot${lost ? ` (${lost} lost on the way)` : ''} and pitches its camp. ${t.name} stays shut in: storm it again when you will, or let hunger do it. They will not hold for ever.`, 'warn');
    return { ok: true };
  }

  /** What can be done about the siege, from the player's own wheel. */
  provider(): ActionProvider {
    return {
      id: 'campaign',
      list: (_ctx, actor, target, out: ActionOption[]) => {
        const s = this.save();
        if (target.kind !== 'self' || actor !== this.sim.state.run.playerId || !s || s.phase === 'done' || s.phase === 'march' || s.phase === 'camp') return;
        const put = (id: string, label: string, preview: string, priority: number, enabled = true, reason?: string): void => {
          out.push({ id, provider: 'campaign', label, category: 'combat', target, priority, enabled, ...(reason ? { reason } : {}), seconds: 0, range: 999, preview });
        };
        const lead = this.leads(), name = this.sim.world.settlements[s.target]?.name ?? 'the place';
        if (s.phase === 'storm' || s.phase === 'before') put('siege.back', lead ? 'Fall back to a siege camp' : 'Beg your lord to fall back', `Out of bowshot, with ${name} still shut in: it loses heart by the day`, 6);
        if (s.phase !== 'siege') return;
        put('siege.storm', 'Storm the walls again', `The host goes against ${name}`, 8, !this.night(), this.night() ? 'Not in the dark: at first light' : undefined);
        if (this.sim.state.run.hero) put('siege.lord', `Go in alone after its lord`, `Into ${name} by a gate left unbarred, to the hall where he sits among his guards`, 7);
        if (this.sim.state.run.hero && drained(this.sim.world.settlements[s.target])) put('siege.drain', 'Go in by the drain and open a gate', `Under the wall of ${name}, up in a street, and lift the bar from inside`, 7);
        if (lead) put('siege.lift', 'Give up the siege', 'The host goes home', 1);
        else put('siege.leave', 'Take your leave of the host', 'The siege goes on without you', 1);
      },
      complete: (_ctx, _actor, o) => {
        const say = (r: { ok: boolean; reason?: string; message?: string }): { ok: boolean; message?: string } => ({ ok: r.ok, message: r.message ?? r.reason });
        switch (o.id) {
          case 'siege.back': return say(this.fallBack());
          case 'siege.storm': return say(this.stormEarly());
          case 'siege.lift': return say(this.retreat());
          case 'siege.leave': this.end('You take your leave of the host. The siege goes on without you.'); return { ok: true };
          case 'siege.lord': return say((this.sim.services.hero as HeroRuntime | undefined)?.throneStroke(this.target) ?? { ok: false, reason: 'Not here' });
          case 'siege.drain': return say((this.sim.services.hero as HeroRuntime | undefined)?.gatesStroke(this.target) ?? { ok: false, reason: 'Not here' });
          default: return { ok: false };
        }
      },
    };
  }

  /**
   * "Ride with the host" (H1): the player joins an army marching against a place — his lord's host, or any friendly army with its
   * orders — and the march is skipped: the days pass as the macro march says (supplies, attrition, the nights in camp), and the
   * player takes over at the camp before the walls (night camp / dawn storm as in `planAttack`). Not in a map journey, nor with a
   * fight about; one campaign at a time.
   */
  rideWith(armyId: number): { ok: boolean; reason?: string } {
    const mil = this.mil();
    if (!mil) return { ok: false, reason: 'There is no war in this world' };
    if (this.phase) return { ok: false, reason: 'A campaign is already under way' };
    if (this.player.travel?.()) return { ok: false, reason: 'You are on a journey: finish it first' };
    const view = mil.armies().find((a) => a.id === armyId);
    const target = view?.target?.settlement;
    if (!view || (view.task !== 'march' && view.task !== 'muster') || target === undefined) return { ok: false, reason: 'That host is not marching against a place' };
    const M = militaryContext(this.sim);
    const a = M.army(armyId);
    if (!a) return { ok: false, reason: 'No such army' };
    const pid = this.sim.state.run.playerId;
    if (!a.men.includes(pid)) {
      const j = mil.joinArmy(armyId);
      if (!j.ok && !a.men.includes(pid)) return { ok: false, reason: j.reason };
    }
    this.begin(armyId, target);
    return { ok: true };
  }

  /** The storm he left in the middle: those who are left of both sides, the gate and the walls as they were, and at it again. */
  private goAgain(): void {
    this.again = 0;
    this.say('It is not over: those who are left go at the walls again, and you with them.', 'danger');
    this.storm(true);
  }

  private strikeCamp(): void {
    const s = this.save();
    if (!s) return;
    // (before the walls the camp stays: the host goes out from it, and may have to come back to it)
    if (s.phase === 'before' && this.tooStrong(s)) return;
    if (s.phase === 'before') { this.say('First light. To arms!', 'danger'); this.storm(); return; }
    this.clearCamp();
    s.phase = 'march';
    this.sim.state.touchExt(CAMPAIGN_KEY);
    if (s.foe !== undefined) { const a = militaryContext(this.sim).army(s.army); if (a) { this.meet(s, a); return; } }
    this.mil()?.order(s.army, { kind: 'attack', settlement: s.target });
    this.say('First light: the camp is struck and the host marches on.');
    this.marchOn();
  }

  private clearCamp(): void {
    const s = this.save();
    const st = this.sim.state;
    for (const id of [...this.sitting, ...this.coming.flatMap((c) => c.men)]) if (!this.sim.services.combat?.isFighting(id)) this.zone.dismiss?.(id);
    this.sitting = [];
    this.coming = [];
    if (s?.camp) {
      for (const id of s.camp.tents) {
        const b = st.buildings.get(id);
        if (!b) continue;
        st.buildings.delete(id);
        const list = st.buildingsAt.get(b.settlement);
        if (list) { const i = list.indexOf(b); if (i >= 0) list.splice(i, 1); }
        st.touchBuilding(b);
      }
      s.camp = undefined;
      this.sim.state.touchExt(CAMPAIGN_KEY);
    }
    this.rebuildProps();
  }

  private rebuildProps(): void {
    this.props.length = 0;
    const c = this.save()?.camp;
    if (c) c.fires.forEach((f, i) => this.props.push({ id: 8_800_000 + i, kind: 'campfire', x: f.x, z: f.z, rot: 0, scale: 1.2 }));
    c?.banners?.forEach((f, i) => this.props.push({ id: 8_800_050 + i, kind: 'banner_pole', x: f.x, z: f.z, rot: f.yaw, scale: 1 }));
    this.propVer++;
  }

  private end(text: string): void {
    const s = this.save();
    if (!s) return;
    this.clearCamp();
    s.phase = 'done';
    this.sim.state.touchExt(CAMPAIGN_KEY);
    // a hero rides where he likes once it is over: the host goes home without him
    if (this.sim.state.run.hero) this.mil()?.discharge?.();
    this.say(text, 'gain');
  }

  /** Sound the retreat (the battle command's button): the host breaks off and turns for home; you fall back with it. */
  retreat(): { ok: boolean; reason?: string } {
    const s = this.save();
    if (!s || s.phase === 'done') return { ok: false, reason: 'There is no host in the field' };
    const M = militaryContext(this.sim);
    const a = M.army(s.army);
    const t = this.sim.world.settlements[s.target];
    const r = this.mil()?.retreat?.(s.army) ?? { ok: false, reason: 'No such army' };
    if (!r.ok) return r;
    // in the storm you fall back with the rearguard, out of bowshot
    if (s.phase === 'storm' && t) {
      const me = this.player.body() ?? { x: a?.x ?? t.x, z: a?.z ?? t.z };
      const dx = me.x - t.x, dz = me.z - t.z, d = Math.hypot(dx, dz) || 1;
      this.player.placeAt(t.x + (dx / d) * (d + 160), t.z + (dz / d) * (d + 160), Math.atan2(dx, dz));
      this.placed?.();
    }
    this.end(s.phase === 'march' ? 'The host turns back for home.' : 'We fall back from the walls. Another day.');
    return { ok: true };
  }

  /** "Storm now": before the walls in daylight the commander need not wait (the battle command's button). */
  stormEarly(): { ok: boolean; reason?: string } {
    const s = this.save();
    if (!s || (s.phase !== 'before' && s.phase !== 'march' && s.phase !== 'siege')) return { ok: false, reason: 'We are not before the walls' };
    if (this.night()) return { ok: false, reason: 'Not in the dark: at first light' };
    const M = militaryContext(this.sim);
    const a = M.army(s.army);
    const t = this.sim.world.settlements[s.target];
    if (!a || !t || Math.hypot(a.x - t.x, a.z - t.z) > 600) return { ok: false, reason: 'We are not yet before the walls' };
    this.storm();
    return { ok: true };
  }

  /** Who the player is with, for the HUD. */
  describe(): string {
    const s = this.save();
    if (!s || s.phase === 'done') return '';
    const me = this.sim.state.persons.get(this.sim.state.run.playerId);
    return `${me ? fullName(me) : ''}, with the host against ${this.sim.world.settlements[s.target]?.name ?? ''}`;
  }

  /** For the camp's look: a tent is a building of the world while it stands. */
  static isTent(kind: string): boolean { return kind === 'tent' && !!BUILDINGS.tent; }
}

export interface PlanAttackOptions {
  /** Who the player rides as (one of the lord's knights: "Fight as him"); default the player as they are. */
  rideAs?: PersonId;
  /** Fresh men to bring the host up to strength (the scenario). */
  reinforce?: Partial<Record<import('../sim/military/types').UnitKind, number>>;
  /** Men to put into the place's garrison (the scenario). */
  garrison?: Partial<Record<import('../sim/military/types').UnitKind, number>>;
  /** Start the host this far (m) from the place along the road from home, rather than at home (the scenario). */
  startAt?: number;
  /** Bring the host up to this many men, and the place's defenders up to that many (the scenario: 250 against 300). */
  armyTo?: number;
  defendersTo?: number;
  /** Ride as one of the knights of the host (the scenario: you start as a knight among the men). */
  asKnight?: boolean;
  /** The defenders stay behind their walls (no field army of their own): the scenario's siege, 300 within. */
  holdDefenders?: boolean;
}

/** A mix of fresh men making up `n`: mostly levy spearmen, a quarter bowmen, men-at-arms, a few sergeants and knights. */
function mixOf(n: number): Partial<Record<import('../sim/military/types').UnitKind, number>> {
  if (n <= 0) return {};
  const archer = Math.round(n * 0.25), man_at_arms = Math.round(n * 0.2), sergeant = Math.round(n * 0.04), knight = Math.max(1, Math.round(n * 0.02));
  return { archer, man_at_arms, sergeant, knight, levy: Math.max(0, n - archer - man_at_arms - sergeant - knight) };
}

/**
 * The lord raises his host against a place, the player rides with it, and the campaign begins: the same step whether it
 * is planned from the ruler's seat or set up by the scenario.
 */
export function planAttack(sim: Simulation, camp: CampaignMode, lord: PersonId, target: number, opts: PlanAttackOptions = {}): { ok: boolean; reason?: string; army?: number } {
  const mil = sim.services.military as MilitaryRuntime | undefined;
  if (!mil) return { ok: false, reason: 'There is no war in this world' };
  const M = militaryContext(sim);
  const lp = sim.state.persons.get(lord);
  const t = sim.world.settlements[target];
  if (!lp || !t) return { ok: false, reason: 'No such place' };
  const theirs = M.realm.holderOf(target);
  if (!theirs || theirs === lp.house) return { ok: false, reason: `${t.name} is your own` };
  if (camp.phase) return { ok: false, reason: 'A campaign is already under way' };
  if (sim.state.run.hero) mil.discharge?.(); // whatever host he last rode with
  // (a hero calling his own host is its first man: it can be raised though his garrison is still on its way home from the last war)
  const own = !!sim.state.run.hero && lord === sim.state.run.playerId;
  const armyId = mil.raiseArmy(lp.house, 'war', { vassals: true, commander: lord, ...(own ? { join: lord } : {}) });
  if (!armyId) return { ok: false, reason: 'There are not enough men to raise' };
  const a = M.army(armyId)!;
  a.readyDay = sim.absDay; // the host marches at once
  a.objective = target;
  if (opts.reinforce) mil.reinforce?.(armyId, opts.reinforce);
  if (opts.garrison) mil.garrison?.(target, opts.garrison);
  if (opts.armyTo) mil.reinforce?.(armyId, mixOf(opts.armyTo - a.men.length));
  if (opts.defendersTo) {
    const have = mil.assaultPlan?.(armyId)?.defenders ?? 0;
    mil.garrison?.(target, mixOf(opts.defendersTo - have));
  }
  a.plan = undefined; // the plan is made from the host as it now stands
  a.supplies = Math.max(a.supplies, a.men.length * 30);
  a.morale = Math.max(a.morale, 0.8);
  if (opts.startAt) {
    const home = sim.world.settlements[a.home] ?? sim.world.nearestSettlement(a.x, a.z);
    const dx = home.x - t.x, dz = home.z - t.z, d = Math.hypot(dx, dz) || 1;
    a.x = t.x + (dx / d) * opts.startAt; a.z = t.z + (dz / d) * opts.startAt; a.px = a.x; a.pz = a.z;
  }
  mil.declareFeud(lp.house, theirs, 30, 'attack');
  if (opts.holdDefenders) { M.data.think[`d${theirs}`] = sim.absDay + 9999; M.data.think[`r${theirs}`] = sim.absDay + 9999; }
  const ordered = mil.order(armyId, { kind: 'attack', settlement: target });
  if (!ordered.ok) return { ok: false, reason: ordered.reason };
  // the player among the men: as one of the lord's knights, or as themselves
  let rider = opts.rideAs ?? sim.state.run.playerId;
  if (opts.asKnight) {
    const knight = mil.roster(armyId).find((r) => r.kind === 'knight' && r.person !== lord && r.person !== a.commander);
    if (knight) rider = knight.person;
  }
  if (rider !== sim.state.run.playerId) {
    const r = sim.dispatch({ type: 'fightAs', personId: rider });
    if (!r.ok) return { ok: false, reason: r.reason };
  }
  if (!a.men.includes(rider)) {
    const j = mil.joinArmy(armyId, rider);
    if (!j.ok && !a.men.includes(rider)) return { ok: false, reason: j.reason };
  }
  // a hero's own host is led by him, not by the first of his men
  if (own && a.men.includes(lord)) { a.commander = lord; seasoned(sim, a.men); }
  camp.begin(armyId, target);
  return { ok: true, army: armyId };
}
