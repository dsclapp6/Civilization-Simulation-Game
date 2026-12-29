// A lord's door (docs/ROADS.md §At a lord's door). The levy at a city's gate buys the streets, and nothing else. The lord's own house, be it a
// palace, a keep or a manor in a village, is shut to whoever has not been let in: he knocks, he says who he is, and is received or is not,
// by what is thought of him there. And nobody who is let in carries a blade: they hang at the door until he comes out again. The same rack
// stands at the gate of a castle (wards.ts). A lord's own people come and go as they are; one who comes to fight, by night or with a host at
// his back, asks nobody.
import type { BuildingKind } from '../../content/types';
import { clamp, hash01, pointInPolygon } from '../../core/math';
import { underArms, warAt } from '../military/underArms';
import type { Rack } from '../hero/rack';
import type { Simulation } from '../sim';
import { DISTRUSTED } from '../standing';
import { fullName, type BuildingState, type Person, type PersonId } from '../state';
import type { Wave3Deps } from '../wave3deps';
import type { Guards } from './guards';
import type { Meeting } from './parties';
import { footing } from './question';

const LORDLY: ReadonlySet<BuildingKind> = new Set<BuildingKind>(['palace', 'keep_stone', 'great_hall', 'manor_house']);
const NAME: Partial<Record<BuildingKind, string>> = { palace: 'palace', keep_stone: 'keep', great_hall: 'hall', manor_house: 'manor' };
/** So well known a knight is let in at any door that is not an enemy's. */
export const KNOWN = 35;
const TICK = 0.25;

/** Is he somebody they would let in here today? A friend and a man of name always; a stranger by what they have heard, once a day. */
export function received(sim: Simulation, sid: number): boolean {
  const f = footing(sim, sid);
  if (f === 'ours' || f === 'friend') return true;
  if (f !== 'stranger') return false;
  if (called(sim, sid)) return true;
  const st = sim.services.standing?.of(sid) ?? 0, name = sim.services.hero?.save()?.renown ?? 0;
  if (st <= DISTRUSTED) return false;
  return name >= KNOWN || hash01(sid, Math.floor(sim.absDay), 83) < clamp(0.12 + Math.max(0, st) / 40 + name / 60, 0.12, 0.9);
}
/** Something he has taken on leads him here: he is looked for. */
export function called(sim: Simulation, sid: number): boolean {
  const s = sim.world.settlements[sid], t = s ? sim.services.hero?.tale?.() : null;
  return !!t?.steps.some((q) => !q.done && q.target && (s.walls?.length ? pointInPolygon(q.target.x, q.target.z, s.walls) : Math.hypot(q.target.x - s.x, q.target.z - s.z) < s.radius));
}

type Place = { sid: number; bid: number; x: number; z: number; name: string; door?: number; leash?: number };

export class Halls {
  private asked: { at: Place; stage: 'name' | 'arms'; by: PersonId; then?: () => void } | null = null;
  private slow = 0;
  quiet: () => boolean = () => false;

  constructor(private readonly sim: Simulation, private readonly deps: Wave3Deps, private readonly guards: Guards, private readonly notify: (kind: 'info' | 'warn' | 'danger' | 'quest', text: string) => void) {}

  private get hero() { return this.sim.services.hero; }
  private get rack(): Rack | undefined { return this.hero?.save()?.racked; }
  /** Let in at the gate of this castle, his arms hanging there. */
  within(sid: number): boolean { const r = this.rack; return !!r && r.sid === sid && r.bid === 0; }

  /** What the door says to him (agents/doors.ts): it stands open to him, or why it does not; null: as any other door. */
  bars(p: Person, b: BuildingState): 'open' | { why: string } | null {
    if (p.id !== this.sim.state.run.playerId || !LORDLY.has(b.kind)) return null;
    // (a manor or a hall is never barred to its own people, or to one who comes to fight; a palace and a keep keep their hours)
    const free = b.kind === 'manor_house' || b.kind === 'great_hall' ? 'open' : null;
    if (!this.hero?.active()) return free;
    const r = this.rack, sid = b.settlement;
    if (r && r.sid === sid && (r.bid === b.id || r.bid === 0)) return 'open';
    const f = footing(this.sim, sid);
    if (f === 'ours' || (underArms(this.sim) && warAt(this.sim, sid)) || this.hero.onStroke?.() || this.hero.save()?.tasks.some((t) => t.state === 'active' && t.ms && t.ms.sid === sid)) return free;
    // (what he goes for where he is an enemy is his own affair, as it was)
    if ((f === 'enemy' || f === 'wanted') && called(this.sim, sid)) return free;
    return { why: `The ${NAME[b.kind]} is not open to strangers.` };
  }

  /** The watch before the castle of a city lets him by: his arms go in at the great door ahead of him, and he may follow them. */
  before(sid: number, by: PersonId): void {
    const s = this.sim.world.settlements[sid], b = (this.sim.state.buildingsAt.get(sid) ?? []).find((q) => q.kind === 'palace' && q.construction >= 1);
    if (!s || !b || !this.hero?.active()) return;
    const q = this.deps.zone?.nav.doorOf(b.id) ?? b;
    this.disarm({ sid, bid: b.id, x: q.x, z: q.z, name: `the castle of ${s.name}`, leash: 46 }, by, () => undefined);
  }

  /** He has knocked at a lord's door: null when it is not one he has to ask at. */
  knock(b: BuildingState, door: number): { ok: boolean; message: string } | null {
    const me = this.sim.state.persons.get(this.sim.state.run.playerId), at = this.deps.player?.body();
    if (!me || !at || typeof this.bars(me, b) !== 'object' || this.bars(me, b) === null) return null;
    const s = this.sim.world.settlements[b.settlement], f = footing(this.sim, b.settlement), by = this.man(at);
    const place: Place = { sid: b.settlement, bid: b.id, x: at.x, z: at.z, name: `the ${NAME[b.kind]} of ${s.name}`, door };
    if (f === 'enemy' || f === 'wanted') {
      if (by) this.guards.set(b.settlement, by, 'You have the face to knock? Take him!');
      return { ok: true, message: 'A shutter opens, and shuts again. Somebody inside is shouting for the guard.' };
    }
    this.asked = { at: place, stage: 'name', by };
    this.open();
    return { ok: true, message: 'You knock. The shutter in the door is drawn back.' };
  }
  private man(at: { x: number; z: number }): PersonId {
    let best = 0, bd = 9;
    for (const a of this.deps.zone?.agents() ?? []) {
      const q = this.sim.state.persons.get(a.personId), dd = Math.hypot(a.x - at.x, a.z - at.z);
      if (q && !q.death && dd < bd && q.id !== this.sim.state.run.playerId && /^(man_at_arms|sergeant|soldier|knight|steward)$/.test(q.career) && !this.hero?.save()?.retinue?.includes(q.id)) { bd = dd; best = q.id; }
    }
    return best;
  }
  private open(): void {
    if (this.sim.clock.speed > 1) this.sim.dispatch({ type: 'setSpeed', speed: 1 });
    this.sim.events.emit('ui', { panel: 'ext', name: 'meet' });
  }

  /** He may go in, and his arms may not. `then`: when he has given them up. */
  disarm(at: Place, by: PersonId, then: () => void): void {
    this.asked = { at, stage: 'arms', by, then };
    this.open();
  }

  meeting(): Meeting | null {
    const a = this.asked;
    if (!a) return null;
    const q = this.sim.state.persons.get(a.by), who = q ? fullName(q) : 'The doorkeeper', me = this.sim.state.persons.get(this.sim.state.run.playerId);
    if (a.stage === 'name') {
      const f = footing(this.sim, a.at.sid);
      return { key: `door${a.at.bid}`, title: `At ${a.at.name}`, who, icon: 'shield', line: 'This is not an alehouse. Who are you, and does anybody in here know it?', options: [
        { id: 'name', label: `"${me ? fullName(me) : 'A knight'}. I ask to be received."`, enabled: true, tone: 'primary', detail: f === 'friend' ? 'They think well of you here' : called(this.sim, a.at.sid) ? 'You are looked for' : 'They let in friends, and names they have heard. Your arms stay at the door' },
        { id: 'leave', label: 'Go away again', detail: 'There are other doors, and other hours', enabled: true },
      ] };
    }
    const arms = this.hero?.armsOn?.() ?? [], more = arms.length > 3 ? ` and ${arms.length - 3} more` : '';
    return { key: `arms${a.at.bid}`, title: `At ${a.at.name}`, who, icon: 'swords', line: 'Nobody goes in to our lord with a blade on him. They hang here, on this nail, and you have them back when you come out.', options: [
      { id: 'give', label: 'Hand over your arms', detail: arms.length ? `${arms.slice(0, 3).join(', ')}${more}` : 'You have none about you: they look, all the same', enabled: true, tone: 'primary' },
      { id: 'leave', label: '"Then I stay outside."', detail: 'You keep your arms, and do not go in', enabled: true },
    ] };
  }

  answer(id: string): { ok: boolean; message: string } {
    const a = this.asked, zone = this.deps.zone;
    if (!a) return { ok: false, message: 'They have turned away.' };
    const say = (t: string): void => { if (a.by && zone?.agent(a.by)) zone.say(a.by, t, 4); };
    this.asked = null;
    if (id === 'name') {
      if (!received(this.sim, a.at.sid)) { say('Never heard of you.'); return { ok: true, message: '"Never heard of you." The shutter closes. Do something they will hear of, or ask again tomorrow.' }; }
      this.asked = { ...a, stage: 'arms' };
      return { ok: true, message: '' };
    }
    if (id !== 'give' || a.stage !== 'arms') { say('As you like.'); return { ok: true, message: 'You leave it at that.' }; }
    const d = this.hero?.save(), kept = this.hero?.giveUpArms?.();
    if (!d || !kept) return { ok: false, message: 'Not now.' };
    this.deps.player?.setDrawn?.(false);
    const men = (this.hero!.band?.().length ?? 0) > 0 && this.hero!.order('all', 'stay').ok;
    d.racked = { sid: a.at.sid, bid: a.at.bid, x: a.at.x, z: a.at.z, day: this.sim.absDay, kept, ...(men ? { men: true } : {}), ...(a.at.leash ? { leash: a.at.leash } : {}) };
    if (a.at.bid && a.at.door !== undefined) zone?.doorBook?.set?.(a.at.bid, a.at.door, true);
    say('Thank you, sir. Mind the step.');
    a.then?.();
    this.sim.requestSave?.('let in');
    return { ok: true, message: `Your arms hang at the ${a.at.bid ? 'door' : 'gate'}.${men ? ' Your men wait outside.' : ''}` };
  }

  step(dt: number): void {
    if ((this.slow -= dt) > 0) return;
    this.slow = TICK;
    const b = this.deps.player?.body(), zone = this.deps.zone, me = this.sim.state.persons.get(this.sim.state.run.playerId);
    if (!b || !zone || !me) return;
    const a = this.asked;
    if (a && (me.death || me.flags.captive || this.sim.services.combat?.isFighting(me.id) || Math.hypot(a.at.x - b.x, a.at.z - b.z) > (a.at.leash ?? 16))) this.asked = null;
    const r = this.rack;
    if (!r || me.death || me.flags.captive || this.sim.services.combat?.isFighting(me.id)) return;
    const s = this.sim.world.settlements[r.sid], d = Math.hypot(r.x - b.x, r.z - b.z), f = footing(this.sim, r.sid);
    const within = r.bid ? (zone.nav.interiorAt?.(b.x, b.z, b.y) ?? -1) === r.bid : !!s.walls && pointInPolygon(b.x, b.z, s.walls);
    if (within) r.been = true;
    const foe = f === 'enemy' || f === 'wanted';
    // (they have become enemies while he was in there: his arms are where he left them, and nobody will hand them to him)
    if (foe ? d > 3 : within ? f !== 'ours' : !(r.been || d > (r.leash ?? 14))) return;
    const here = this.sim.services.combat ? this.man(r) : 0;
    this.giveBack(r);
    if (!foe && d < 16 && here && zone.agent(here)) zone.say(here, 'Your arms, sir. All there.', 3.5);
    this.notify('info', foe ? 'Your arms, on their nail, and nobody quick enough. You take them.' : d < 16 ? 'They hand you back your arms.' : 'A boy comes running after you with your arms.');
  }
  private giveBack(r: Rack): void {
    const d = this.hero!.save()!;
    delete d.racked;
    this.hero!.takeBackArms?.(r.kept);
    if (r.men) this.hero!.order('all', 'follow');
  }
  clear(): void { this.asked = null; }
}
