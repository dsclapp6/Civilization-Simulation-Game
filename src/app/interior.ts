// Interiors in the world (docs/INTERIORS.md): the glue. The navigation is given the plans of insides (the building recipes) and
// the placement of the models; the renderer is told each frame which insides to draw and how far each door stands open; the
// player gets the verbs of doors — open, shut, knock, pick, force — and of the chests behind them, and "Go inside" / "Leave" for those who want them on the wheel, and
// sleeping in a bed of his own. Walking into a shut door opens it (unless it is locked, which is said), and it swings to behind.
import type { ActionOption, ActionProvider } from '../sim/actions';
import type { Simulation } from '../sim/sim';
import { fullName, type BuildingState, type Household, type Person, type PersonId } from '../sim/state';
import { burglarSkill, emptyChest, feel, learnLock, LOCK_NAME, lockGrade, noticeRange, PICK, pickSeconds, skillNeeded, yields } from '../sim/burglary';
import { itemKey } from '../sim/economy/types';
import { answerKnock } from '../sim/knocking';
import { hash01 } from '../core/math';
import { formatMoney } from '../sim/money';
import { interiorPlan } from '../assets/interiors/plan';
import { placedRot, placedY, WALL_PIECES, type WallPiece } from '../assets/buildings/placement';
import type { InteriorSource, Loaded } from '../agents/nav/interiors';
import { INSIDE_RADIUS } from '../agents/nav/interiors';
import type { Zone } from '../agents/zone';
import type { PlayerApi } from '../player/types';
import type { GameRenderer, InteriorsView } from '../render/types';
import { BUILDINGS } from '../content/types';

/** The plans and the placement of models, for the navigation (a pure function of the world and the buildings). */
export function interiorSource(world: Simulation['world'], buildings?: () => Iterable<WallPiece>): InteriorSource {
  return {
    plan: (kind, level, culture, seed) => interiorPlan(kind, level, culture, seed),
    place: (b) => {
      // a tower's door is not turned into a length of wall (placement.ts towerTurn): the renderer reads the same pieces
      const pieces = b.kind === 'tower' && buildings ? [...buildings()].filter((q) => WALL_PIECES.has(q.kind)) : undefined;
      const rot = placedRot(world, b, pieces);
      return { rot, y: placedY(world, b, rot) };
    },
  };
}

const FORCE_SECONDS = 4;

export class InteriorMode {
  private readonly view: InteriorsView;

  constructor(private readonly sim: Simulation, private readonly renderer: GameRenderer, private readonly player: PlayerApi, private readonly zone: Zone) {
    zone.nav.setInteriorSource(interiorSource(sim.world, () => sim.state.buildings.values()));
    const rooms: Array<{ id: number; plan: Loaded['plan']; inside: boolean; level: number }> = [];
    this.view = {
      rooms,
      doorAngle: (b, lx, lz) => {
        // (the loose stones in a cell's wall: in their place, or out of it)
        const pl = zone.below?.id === b ? zone.below.plan : undefined, g = pl?.plug, pen = pl?.pen;
        // (his things on the prisoners' bench: there, or not)
        if (pen && Math.abs(pen.x - lx) < 0.01 && Math.abs(pen.z - lz) < 0.01) return sim.services.below?.gear?.()?.here ? 1 : 0;
        return g && Math.abs(g.x - lx) < 0.01 && Math.abs(g.z - lz) < 0.01 ? (sim.services.below?.holed?.() ? 1 : 0) : zone.doors.angleAt(b, lx, lz);
      },
    };
    renderer.setInteriors?.(() => this.frameView());
    sim.actions.roofed = (who, id) => who === sim.state.run.playerId && this.where?.id === id;
    // (he lies down in it when the sleep begins, however he came to choose it)
    sim.events.on('skip', (e) => { if (e.phase === 'start' && e.kind === 'sleep') this.lieDown(sim.state.run.playerId); });
    zone.bedside = () => (this.myBed(sim.state.run.playerId) ? this.where?.id ?? -1 : -1);
    zone.doors.expected = (_p, b) => !!sim.services.hero?.marks?.().some((m) => m.now && zone.whereabouts(m.person).building === b.id);
  }

  /** Inside a building now (the one whose rooms the player stands in), or null. */
  get where(): BuildingState | null {
    if (this.zone.below) return null;
    const r = this.zone.indoors.drawn.find((q) => q.inside);
    return r ? r.loaded.b : null;
  }
  /** Kept for the old callers: the game no longer leaves the world to go in. */
  get active(): boolean { return false; }

  private frameView(): InteriorsView {
    const rooms = this.view.rooms as InteriorsView['rooms'][number][];
    rooms.length = 0;
    const u = this.zone.below;
    for (const r of this.zone.indoors.drawn) rooms.push({ id: r.id, plan: r.loaded.plan, inside: r.inside, level: r.level, ...(u && u.id === r.id ? { at: { x: u.x, y: u.y, z: u.z, rot: u.rot } } : {}) });
    return this.view;
  }

  /** Per frame: a knock that is being answered (the player's body opens the doors it walks into, src/player/controller.ts bumpDoor). */
  update(): void { const q = this.asked; if (q && this.sim.absDay >= q.at) { this.asked = null; this.answered(q); } }

  /** The nearest usable door of a loaded building to the player (index), within `r` metres. */
  private nearestDoor(bid: number, r: number): { l: Loaded; i: number; dist: number } | null {
    const l = this.zone.nav.interiors.loaded.get(bid);
    const b = this.player.body?.();
    if (!l || !b) return null;
    const loc = this.zone.nav.interiors.toLocal(l, b.x, b.z, { x: 0, z: 0 });
    let best = -1, bd = r;
    l.plan.doors.forEach((d, i) => {
      if (d.kind === 'small' || d.kind === 'arch' || d.open) return;
      if (Math.abs(d.y + l.y - b.y) > 1.4) return;
      const dd = Math.hypot(d.x - d.nx * d.t * 0.5 - loc.x, d.z - d.nz * d.t * 0.5 - loc.z);
      if (dd < bd) { bd = dd; best = i; }
    });
    return best >= 0 ? { l, i: best, dist: bd } : null;
  }

  /** The doors' verbs, "Go inside" / "Leave", sleeping in one's bed. */
  provider(): ActionProvider {
    return {
      id: 'interior',
      list: (ctx, actor, target, out: ActionOption[]) => {
        if (actor !== this.sim.state.run.playerId) return;
        const me = this.sim.state.persons.get(actor);
        if (!me) return;
        const inside = this.where;
        if (target.kind === 'self') {
          if (inside) {
            out.push({ id: 'leave', provider: 'interior', label: 'Leave', category: 'travel', target, priority: 2, enabled: true, seconds: 0, range: 999, preview: `Out of the ${BUILDINGS[inside.kind].name.toLowerCase()}` });
            const bed = this.myBed(actor);
            if (bed) out.push({ id: 'bed', provider: 'interior', label: 'Sleep in your bed', category: 'rest', target, priority: 9, enabled: true, seconds: 0, range: 999, preview: 'As many hours as you like' });
          }
          return;
        }
        if (target.kind !== 'building') return;
        const b = this.sim.state.buildings.get(target.id);
        if (!b) return;
        // at his own bedside E is for the bed
        if (inside?.id === b.id && this.myBed(actor)) out.push({ id: 'bed', provider: 'interior', label: 'Sleep in your bed', category: 'rest', target, priority: 70, enabled: true, seconds: 0, range: 999, preview: 'As many hours as you like' });
        const nd = this.nearestDoor(b.id, 2.6);
        if (nd) {
          const d = nd.l.plan.doors[nd.i];
          const open = this.zone.doors.isOpen(b.id, nd.i);
          const lock = d.outer ? this.zone.doors.lockFor(me, b, nd.i) : { locked: false, why: '' };
          const label = d.outer ? (open ? 'Shut the door' : 'Open the door') : (open ? 'Shut the chamber door' : 'Open the chamber door');
          out.push({
            id: open ? 'door.shut' : 'door.open', provider: 'interior', label, category: 'use', target, priority: 9, enabled: open || !lock.locked,
            reason: !open && lock.locked ? lock.why : undefined, seconds: 0, range: 4, data: nd.i,
          });
          if (!open && lock.locked) {
            out.push({ id: 'door.knock', provider: 'interior', label: 'Knock', category: 'social', target, priority: 8, enabled: true, seconds: 1.5, range: 4, data: nd.i, preview: 'Ask to be let in' });
            this.offerPick(out, me, target, nd.i, b, 'door');
            out.push({ id: 'door.force', provider: 'interior', label: 'Force the door', category: 'use', target, priority: 1, enabled: true, seconds: FORCE_SECONDS, range: 4, data: nd.i, preview: 'Break in — a crime the law will hear of', anim: 'work_lift' } as ActionOption);
          }
        }
        this.offerChest(out, me, target, b);
        // "Go inside" for those who want it on the wheel: through the main door, if it may be opened
        const l = this.zone.nav.interiors.loaded.get(b.id);
        if (l && l.plan.main >= 0 && !inside) {
          const lock = this.zone.doors.lockFor(me, b, l.plan.main);
          out.push({
            id: 'enter', provider: 'interior', label: this.sim.services.hero?.bazaarOf(b.settlement)?.id === b.id ? 'Go into the bazaar' : 'Go inside', category: 'social', target, priority: 6, enabled: !lock.locked && b.construction >= 1 && !b.onFire,
            reason: b.construction < 1 ? 'It is still being built' : b.onFire ? 'It is on fire' : lock.locked ? lock.why : undefined,
            seconds: 0, range: 6 + Math.max(BUILDINGS[b.kind].w, BUILDINGS[b.kind].d) / 2, preview: `Into the ${BUILDINGS[b.kind].name.toLowerCase()}`,
          });
        }
        void ctx;
      },
      complete: (_ctx, actor, option) => {
        const me = this.sim.state.persons.get(actor);
        if (!me) return { ok: false };
        if (option.id === 'leave') return this.leave() ? { ok: true } : { ok: false, message: 'There is no way out from here.' };
        if (option.id === 'bed') return this.myBed(actor) ? { ok: true, ui: { panel: 'rest' } } : { ok: false, message: 'There is no bed of yours here.' };
        if (option.target.kind !== 'building') return { ok: false };
        const b = this.sim.state.buildings.get(option.target.id);
        if (!b) return { ok: false };
        const di = typeof option.data === 'number' ? option.data : -1;
        switch (option.id.replace(/\.\d$/, '')) {
          case 'door.open': this.zone.doors.set(b.id, di, true); return { ok: true };
          case 'door.shut': this.zone.doors.set(b.id, di, false); return { ok: true };
          case 'door.knock': return this.knock(me.id, b, di);
          case 'door.pick': return this.pick(me, b, di, 'door');
          case 'chest.pick': return this.pick(me, b, di, 'chest');
          case 'chest.search': return this.search(me, b);
          case 'door.force': {
            this.zone.doors.force(b.id, di);
            const body = this.player.body?.();
            const occupied = this.zone.indoors.count > 0 || b.occupied;
            const law = this.sim.services.law;
            const near = this.noticed(me, true);
            if (near) this.zone.say(near, 'Thieves! Thieves!', 4);
            const heard = law?.breakIn?.(me.id, b.settlement, body?.x ?? b.x, body?.z ?? b.z, occupied) ?? false;
            const seen = this.sim.services.wilds?.wrong?.('door') ?? false;
            return { ok: true, message: seen ? 'The door gives with a crack, and the watch has seen you at it.' : heard ? 'The door gives. Someone cries out — the law will hear of this.' : 'The door gives with a crack.' };
          }
          case 'enter': return this.enter(b.id) ? { ok: true } : { ok: false, message: 'You cannot go in.' };
          default: return { ok: false };
        }
      },
    };
  }

  // ---- locks and chests (sim/burglary.ts, docs/INTERIORS.md §Locks) ----

  private picks(me: Person): number { return me.inventory[itemKey(PICK)] ?? 0; }
  private thief(): boolean { return this.sim.state.run.hero?.cls === 'thief'; }
  /** Chests emptied lately: nothing more is in them for some days (kept for the session; the purse they came out of is poorer for good). */
  private readonly emptied = new Map<number, number>();

  private offerPick(out: ActionOption[], me: Person, target: ActionOption['target'], data: number, b: BuildingState, what: 'door' | 'chest'): void {
    const grade = lockGrade(b), skill = burglarSkill(me), need = skillNeeded(grade, this.thief());
    const no = this.picks(me) < 1 && grade > 0 ? 'You have no lockpick. Markets and pedlars sell them' : skill < need ? `${LOCK_NAME[grade]}: Stealth ${need} opens it, yours is ${skill}` : '';
    const night = this.sim.absDay % 1 < 0.23 || this.sim.absDay % 1 > 0.87;
    out.push({
      id: `${what}.pick.${feel(grade, skill)}`, provider: 'interior', label: what === 'chest' ? 'Pick the chest' : grade === 0 ? 'Lift the latch' : 'Pick the lock', category: 'use', target,
      priority: what === 'chest' ? 9 : this.thief() || night ? 8.5 : 2, enabled: !no, reason: no ? no[0].toUpperCase() + no.slice(1) : undefined,
      seconds: pickSeconds(grade, skill), range: 4, data, anim: 'work_lift', preview: `${LOCK_NAME[grade]} · a crime`,
    });
  }

  /** The household's chest, when he stands at it and it is not his own. */
  private offerChest(out: ActionOption[], me: Person, target: ActionOption['target'], b: BuildingState): void {
    if (this.where?.id !== b.id || this.zone.doors.owns(me, b) || !this.chestNear(b.id)) return;
    if ((this.emptied.get(b.id) ?? -1) > this.sim.absDay) return;
    if (lockGrade(b) >= 2) this.offerPick(out, me, target, 0, b, 'chest');
    else out.push({ id: 'chest.search', provider: 'interior', label: 'Search the chest', category: 'use', target, priority: 9, enabled: true, seconds: 3, range: 6, anim: 'work_lift', preview: 'Theft' });
  }

  private chestNear(id: number): boolean {
    const l = this.zone.nav.interiors.loaded.get(id), b = this.player.body?.();
    if (!l || !b) return false;
    const p = this.zone.nav.interiors.toLocal(l, b.x, b.z, { x: 0, z: 0 });
    return l.plan.furniture.some((f) => f.kind === 'chest' && Math.abs(f.y + l.y - b.y) < 1 && Math.hypot(f.x - p.x, f.z - p.z) < 1.7);
  }

  /** Whoever notices what he is about: someone awake in the same house, or near enough outside with nothing between; 0 for nobody. */
  private noticed(me: Person, loud: boolean): PersonId {
    const b = this.player.body?.();
    if (!b) return 0;
    const f = this.sim.absDay % 1, r = noticeRange(f < 0.23 || f > 0.87, burglarSkill(me), loud);
    const mine = (id: PersonId): boolean => id === me.id || !!this.sim.services.hero?.company?.(id);
    let best = 0, bd = r;
    for (const o of this.zone.indoors.people()) {
      if (mine(o.person) || (o.anim === 'sleep' && !loud) || Math.abs(o.y - b.y) > 2) continue;
      const d = Math.hypot(o.x - b.x, o.z - b.z);
      if (d < bd) { bd = d; best = o.person; }
    }
    for (const a of this.zone.agents()) {
      if (!a.visible || mine(a.personId)) continue;
      const d = Math.hypot(a.x - b.x, a.z - b.z);
      if (d >= bd) continue;
      // with his back to it he hears nothing of a quiet hand, unless he is close
      if (!loud && d > 4 && Math.cos(a.draw.yaw - Math.atan2(b.x - a.x, b.z - a.z)) < 0.2) continue;
      if (this.zone.nav.lineClear && !this.zone.nav.lineClear(a.x, a.z, b.x, b.z)) continue;
      bd = d; best = a.personId;
    }
    return best;
  }

  /** Someone saw: a shout, the law, and the household does not forget it. */
  private caught(me: Person, b: BuildingState): boolean {
    const who = this.noticed(me, false);
    const watch = this.sim.services.wilds?.wrong?.('chest') ?? false;
    if (!who) return watch;
    this.zone.say(who, 'Stop, thief!', 4);
    const body = this.player.body?.();
    this.sim.services.law?.breakIn?.(me.id, b.settlement, body?.x ?? b.x, body?.z ?? b.z, true);
    for (const id of new Set([who, ...(this.householdOf(b)?.members ?? [])])) {
      const p = this.sim.state.persons.get(id);
      if (p) { p.opinions[me.id] = Math.max(-100, (p.opinions[me.id] ?? 0) - 25); this.sim.state.touch(p); }
    }
    return true;
  }

  private householdOf(b: BuildingState): Household | undefined {
    for (const hh of this.sim.state.households.values()) if (hh.home === b.id) return hh;
    return b.household ? this.sim.state.households.get(b.household) : undefined;
  }

  private pick(me: Person, b: BuildingState, door: number, what: 'door' | 'chest'): { ok: boolean; message: string } {
    const grade = lockGrade(b), k = itemKey(PICK);
    const open = yields(grade, burglarSkill(me), this.sim.actions.performance(me.id), this.thief());
    learnLock(this.sim, me, grade, open);
    const seen = this.caught(me, b);
    if (!open) {
      if (grade > 0) { me.inventory[k] = (me.inventory[k] ?? 1) - 1; if (me.inventory[k] <= 0) delete me.inventory[k]; }
      this.sim.state.touch(me);
      const left = this.picks(me);
      return { ok: false, message: seen ? 'You are seen!' : grade === 0 ? 'The latch slips back.' : `The pick snaps. ${left ? `${left} left.` : 'It was your last.'}` };
    }
    if (what === 'chest') { const r = this.search(me, b, true); return seen ? { ok: r.ok, message: `You are seen! ${r.message}` } : r; }
    this.zone.doors.unlock(b.id, door);
    return { ok: true, message: seen ? 'It gives, but you are seen!' : 'The lock gives.' };
  }

  private search(me: Person, b: BuildingState, checked = false): { ok: boolean; message: string } {
    const seen = !checked && this.caught(me, b);
    const hh = this.householdOf(b), rng = this.sim.rng('burglary');
    const got = emptyChest(hh, lockGrade(b), () => rng.next());
    this.emptied.set(b.id, this.sim.absDay + 8);
    me.money += got.pence;
    for (const g of got.goods) me.inventory[g.key] = (me.inventory[g.key] ?? 0) + g.qty;
    if (hh) this.sim.state.touchHousehold(hh);
    this.sim.state.touch(me);
    const what = [got.pence > 0 ? formatMoney(got.pence) : '', ...got.goods.map((g) => `${g.qty} ${g.key.split('#')[0].replace(/_/g, ' ')}`)].filter(Boolean);
    return { ok: true, message: `${seen ? 'You are seen! ' : ''}${what.length ? `You take ${what.join(', ')}.` : 'Old linen, and nothing under it.'}` };
  }

  /** Knocking: whoever is at home comes to the door, and opens it or does not (sim/knocking.ts). */
  private knock(me: PersonId, b: BuildingState, door: number): { ok: boolean; message: string } {
    const st = this.sim.state;
    const lordly = this.sim.services.wilds?.knock?.(b, door);
    if (lordly) return lordly;
    let answer: PersonId = 0, abed: PersonId = 0;
    for (const hh of st.households.values()) {
      if (hh.home !== b.id) continue;
      for (const m of hh.members) {
        const w = this.zone.whereabouts(m), q = st.persons.get(m);
        if (w.building !== b.id || !w.indoors || !q || q.death) continue;
        if (this.sim.absDay - q.birthDay < 16 * 8) continue; // (a small child does not come to the door)
        if (w.activity === 'sleep') abed ||= m; else { answer = m; break; }
      }
    }
    // (a door is not answered the moment it is struck: the step on the floor inside, then the voice)
    const wait = 1.6 + 1.6 * hash01(b.id, Math.floor(this.sim.absDay * 48));
    this.asked = { at: this.sim.absDay + wait / 1800, me, b, door, who: answer || abed };
    return { ok: true, message: '' };
  }

  /** A knock on its way to an answer; and how often he has knocked at a door in this half of the day. */
  private asked: { at: number; me: PersonId; b: BuildingState; door: number; who: PersonId } | null = null;
  private readonly knocks = new Map<string, number>();

  private answered(q: NonNullable<InteriorMode['asked']>): void {
    const st = this.sim.state, me = st.persons.get(q.me), p = st.persons.get(q.who);
    const body = this.player.body?.();
    if (!me || !body || Math.hypot(body.x - q.b.x, body.z - q.b.z) > 22) return;
    if (!p) { this.sim.events.emit('notify', { text: 'Nobody comes to the door.', kind: 'info', person: me.id }); return; }
    const half = Math.floor(this.sim.absDay * 2), key = `${q.b.id}:${half}`, again = this.knocks.get(key) ?? 0;
    if (this.knocks.size > 60) this.knocks.clear();
    this.knocks.set(key, again + 1);
    const w = this.sim.view.weather();
    const r = answerKnock({
      opinion: p.opinions[me.id] ?? 0, kin: p.household === me.household || p.spouse === me.id || p.father === me.id || p.mother === me.id || me.father === p.id || me.mother === p.id,
      neighbour: p.settlement === me.settlement, house: me.house !== 0 && me.house === p.house, above: me.rankTier - p.rankTier,
      hour: (this.sim.absDay % 1) * 24, armed: this.player.drawn?.() ?? false, foul: w.rain > 0.2 || w.snow > 0.2, hurt: me.health.hp < 0.5,
      roll: hash01(q.b.id, half, 77), again,
    });
    if (r.open) {
      this.zone.doors.invite(me.id, q.b.id, this.sim.absDay + 0.12);
      this.zone.doors.set(q.b.id, q.door, true);
    } else if (again >= 2) { p.opinions[me.id] = Math.max(-100, (p.opinions[me.id] ?? 0) - 3); st.touch(p); }
    this.sim.events.emit('notify', { text: `${fullName(p)}${r.open ? '' : ', through the door'}: \u201c${r.line}\u201d`, kind: 'info', person: me.id });
  }

  /** Into the building by its main door: the door opens, and he is a step inside it. */
  enter(buildingId: number): boolean {
    const l = this.zone.nav.interiors.loaded.get(buildingId);
    if (!l || l.plan.main < 0) return false;
    const d = l.plan.doors[l.plan.main];
    const lx = d.x - d.nx * (d.t + 0.6), lz = d.z - d.nz * (d.t + 0.6);
    const w = this.zone.nav.interiors.toWorld(l, lx, lz, { x: 0, z: 0 });
    this.zone.doors.pass(buildingId, l.plan.main, 2.4);
    this.player.placeAt(w.x, w.z, Math.atan2(-d.nx, -d.nz) + l.rot, l.y + d.y);
    return true;
  }

  /** Out of the building he is in, by the nearest outer door, a step outside it. */
  leave(): boolean {
    const b = this.where;
    const body = this.player.body?.();
    if (!b || !body) return false;
    const l = this.zone.nav.interiors.loaded.get(b.id);
    if (!l) return false;
    const loc = this.zone.nav.interiors.toLocal(l, body.x, body.z, { x: 0, z: 0 });
    let best = -1, bd = Infinity;
    l.plan.doors.forEach((d, i) => {
      if (!d.outer || d.kind === 'small' || (b.kind === 'tower' && d.y > 5)) return;
      const dd = Math.hypot(d.x - loc.x, d.z - loc.z) + Math.abs(d.y + l.y - body.y) * 4;
      if (dd < bd) { bd = dd; best = i; }
    });
    if (best < 0) return false;
    const d = l.plan.doors[best];
    const w = this.zone.nav.interiors.toWorld(l, d.sx, d.sz, { x: 0, z: 0 });
    this.zone.doors.pass(b.id, best, 2.4);
    this.player.placeAt(w.x, w.z, Math.atan2(d.nx, d.nz) + l.rot, d.sy > 0.5 ? l.y + d.sy : undefined);
    return true;
  }

  /** The bed of his own household within reach in the building he is in. */
  private myBed(me: PersonId): { x: number; y: number; z: number; yaw: number } | null {
    const b = this.where;
    const body = this.player.body?.();
    if (!b || !body) return null;
    const p = this.sim.state.persons.get(me);
    let home = false;
    for (const hh of this.sim.state.households.values()) if (hh.home === b.id && hh.members.includes(me)) home = true;
    if (!home && !(p && b.household && p.household === b.household)) return null;
    const l = this.zone.nav.interiors.loaded.get(b.id);
    if (!l) return null;
    const loc = this.zone.nav.interiors.toLocal(l, body.x, body.z, { x: 0, z: 0 });
    let best: { x: number; y: number; z: number; yaw: number } | null = null, bd = 2.4;
    for (const s of l.plan.spots) {
      if (s.use !== 'sleep' || Math.abs(s.y + l.y - body.y) > 0.8) continue;
      const d = Math.hypot(s.x - loc.x, s.z - loc.z);
      if (d < bd) { bd = d; best = { x: s.x, y: s.y, z: s.z, yaw: s.yaw }; }
    }
    if (!best) return null;
    const w = this.zone.nav.interiors.toWorld(l, best.x, best.z, { x: 0, z: 0 });
    return { x: w.x, y: l.y + best.y, z: w.z, yaw: best.yaw + l.rot };
  }

  private lieDown(me: PersonId): void {
    const bed = this.myBed(me);
    if (bed) this.player.placeAt(bed.x, bed.z, bed.yaw, bed.y);
  }

  /** Leaves the building before another body is taken over (nothing to do: he is in the world). */
  exit(): void { /* the player is always in the world */ }

  dispose(): void {
    this.renderer.setInteriors?.(null);
    this.zone.nav.setInteriorSource(null);
    void INSIDE_RADIUS;
  }
}
