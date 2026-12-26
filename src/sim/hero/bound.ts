// Behind the bars (docs/INTERIORS.md §Taken). The hero was beaten by too many, or fell under a castle: he wakes in the first cell with
// nothing but his shirt. What he carried is in the chest of the guardroom. Getting out is his own business, and there are several ways:
//
//   the gaoler comes when he is called, and can be fooled (a fever), beaten at dice, promised gold, or made angry enough to come in
//   the one in the next cell knows the gaoler's habits, and what is wrong with the wall
//   the wall has a loose stone in it, and behind the stone there is a nail
//
// Then the guardroom, the chest, whoever he cares to let out on the way, and up the stair with a sword in his hand or out by the drain.
import type { BuildingState, PersonId } from '../state';
import { fullName } from '../state';
import type { ActionOption, ActionOutcome } from '../actions';
import { clamp } from '../../core/math';
import { formatMoney } from '../money';
import type { Meeting } from '../wilds/parties';
import { CRIMES, JOB, T, type Below } from './below';
import { terms, turnCoat, type Terms } from './turncoat';
import type { GearSlot, ItemInst } from './types';

export type Why = 'ambush' | 'fell' | 'beaten';
export interface Bound {
  bid: number; sid: number; since: number; cell: number; why: Why;
  /** The quest of the tale it belongs to. */
  tale?: string;
  kept: { equip: Partial<Record<GearSlot, number>>; bag: ItemInst[]; money: number; goods: Record<string, number> };
  /** He is out of the cell; he has his arms again. */
  loose?: boolean; got?: boolean;
  /** What the one next door has told him. */
  told?: { gaoler?: boolean; way?: boolean };
  /** Work done on the loose stone (3 = out), and the nail behind it. */
  stone?: number; nail?: boolean;
  /** Tricks that failed, by name; what he has promised the gaoler (pence). */
  tries: Record<string, number>;
  owes?: number;
  /** How he comes out by the door: his price was paid, or he has changed his lord (turncoat.ts). */
  quit?: 'paid' | 'sworn';
}

/** Turns of work before the stone comes out. */
export const STONE = 3;
/** Seconds the gaoler looks at a sick man before he sees that he is not; seconds before the others look up from their table. */
const LOOKS = 9, QUIET = 11;
/** Seconds he will not come again after he has been made a fool of. */
const SULKS = 22;

type Give = Partial<ActionOption> & Pick<ActionOption, 'id' | 'label'>;

export class BoundScene {
  private asked: 'wake' | 'gaoler' | 'next' | 'terms' | 'oath' | null = null;
  private line = '';
  private clock = 0;
  /** What the gaoler is doing about him. */
  private gaoler: 'home' | 'coming' | 'here' | 'going' | 'in' | 'over' | 'asleep' = 'home';
  private until = 0;
  private sulks = 0;
  private doze: PersonId = 0;

  constructor(private readonly W: Below) {}

  private get rec(): Bound | undefined { return this.W.H.data()?.below?.bound; }
  private name(): string { return this.W.sim.world.settlements[this.rec?.sid ?? -1]?.name ?? ''; }
  private rng() { return this.W.sim.rng('hero.bound'); }

  entered(): void { this.asked = null; this.gaoler = 'home'; this.doze = 0; this.sulks = 0; }
  /** The door of a cell the gaoler may pass now (−1 = none). */
  visiting(): number { return this.gaoler === 'over' || this.gaoler === 'in' ? this.rec?.cell ?? -1 : -1; }
  dozing(id: PersonId): boolean { return id !== 0 && this.doze === id; }

  // ---- taken ----

  begin(b: BuildingState, sid: number, why: Why, tale?: string): boolean {
    const { W } = this, H = W.H, d = H.data(), me = H.me(), S = W.save();
    if (!d || !me || !S) return false;
    const f = W.combat?.fightOf?.(me.id) ?? 0;
    if (f) W.combat?.disperse?.(f);
    S.bound = { bid: b.id, sid, since: H.day, cell: 0, why, ...(tale ? { tale } : {}), kept: { equip: {}, bag: [], money: 0, goods: {} }, tries: {} };
    this.strip();
    // the place is as it always is: its cells full, its keepers whole, the first cell empty
    W.fresh(b.id);
    me.health.hp = Math.max(me.health.hp, 0.62);
    W.combat?.mend?.(me.id);
    if ((d.retinue?.length ?? 0) > 0) d.waiting = true;
    const r = W.enter('dungeon', sid, 'bed0');
    if (!r.ok) { this.restore(); delete S.bound; return false; }
    this.asked = 'wake';
    this.line = why === 'ambush'
      ? `There were too many of them. You remember the road, and a sack over your head, and a long time across somebody's saddle. This is straw. That is a wall. Whoever carried you here has taken your arms, your purse and your boots, and turned a key.`
      : why === 'fell'
        ? 'You came down here of your own will. Now you are on the other side of the bars, in your shirt, and somebody is laughing in the guardroom.'
        : 'They did not kill you. A live man is worth something, they think. Your arms went one way and you went the other, down a stair, and a key turned.';
    W.ask();
    W.sim.requestSave?.('taken');
    H.touch();
    return true;
  }

  private strip(): void {
    const H = this.W.H, d = H.data()!, me = H.me()!, k = this.rec!.kept;
    k.equip = { ...d.equip }; k.bag = d.bag; k.money += me.money;
    for (const [g, n] of Object.entries(me.inventory)) k.goods[g] = (k.goods[g] ?? 0) + n;
    d.bag = []; d.equip = {};
    me.flags.cell = true; // (in a prisoner's rags until his own things are on his back again)
    me.money = 0; me.inventory = {};
    this.W.sim.state.touch(me);
    H.recompute();
  }
  private restore(): void {
    const H = this.W.H, d = H.data()!, me = H.me()!, r = this.rec!, k = r.kept;
    const found = d.bag;
    d.bag = [...k.bag, ...found];
    // (what he picked up on the way stays in his hand only where there was nothing before)
    d.equip = { ...d.equip, ...k.equip };
    delete me.flags.cell;
    me.money += Math.max(0, k.money - (r.owes ?? 0));
    for (const [g, n] of Object.entries(k.goods)) me.inventory[g] = (me.inventory[g] ?? 0) + n;
    r.kept = { equip: {}, bag: [], money: 0, goods: {} };
    this.W.sim.state.touch(me);
    H.recompute();
  }

  /** Beaten on the way out: he is put back, and those he let out with him. */
  again(): void {
    const { W } = this, H = W.H, d = H.data()!, me = H.me()!, g = W.gaol(), r = this.rec;
    if (!g || !r) return;
    if (r.got) { r.got = false; this.strip(); } else if (d.bag.length) { r.kept.bag.push(...d.bag); d.bag = []; d.equip = {}; H.recompute(); }
    r.loose = false; r.nail = false; r.stone = Math.min(r.stone ?? 0, 1);
    g.open &= ~1; g.keys = false;
    // those who came out with him go back behind their bars, as far as there are cells for them
    for (const id of W.present()) {
      if (!d.retinue?.includes(id)) continue;
      const i = g.held.findIndex((h, k) => k > 0 && !h);
      if (i < 0) break;
      g.held[i] = id; g.open &= ~(1 << i);
      d.retinue = d.retinue.filter((x) => x !== id);
    }
    // and there are as many keepers as before
    for (const id of g.men) { const p = W.sim.state.persons.get(id); if (p && !p.death) { p.health.hp = 1; W.combat?.mend?.(id); } }
    g.men = W.replace(g.men, r.sid, g.level);
    me.health.hp = Math.max(me.health.hp, 0.62);
    W.combat?.mend?.(me.id);
    this.entered();
    const m = W.mark('bed0');
    if (m) W.player?.placeAt(m.wx, m.wz, m.wyaw, m.wy);
    // (and every door down here is shut again, his own first)
    if (W.zone?.below) W.zone.doorBook?.forget?.(W.zone.below.id);
    W.people();
    H.notify('danger', 'You wake on the same straw. The key has been turned twice this time.');
    this.sulks = this.clock + 8;
    H.touch();
  }

  /** Up in the air again: a free man. */
  left(sid: number): void {
    const { W } = this, H = W.H, d = H.data(), S = W.save(), r = this.rec;
    if (!d || !S || !r) return;
    const quit = r.quit;
    if (!r.got) this.restore();
    delete S.bound;
    if (quit) {
      H.notify('quest', quit === 'paid' ? `They count it twice, and give you a receipt. Your arms, your boots, and the open air.${d.waiting ? ' Your men are waiting to hear your horn.' : ''}` : 'Your arms, your boots, and the open air. The men in the yard nod to you. You are one of theirs.');
      H.touch();
      W.sim.requestSave?.('released');
      return;
    }
    S.escapes = (S.escapes ?? 0) + 1;
    d.renown += 6;
    H.gainXp(90 + (d.level ?? 1) * 22, 'out of the dungeon');
    H.notify('quest', `You are out. They will tell this one in the taverns: nobody has ever walked out of the dungeon of ${W.sim.world.settlements[sid]?.name ?? 'that place'} before.${d.waiting ? ' Your men are waiting to hear your horn.' : ''}`);
    H.touch();
    W.sim.requestSave?.('escaped');
  }

  /** The gaoler is down: a prisoner with nothing in his hands has what fell out of his. */
  mace(): void {
    const H = this.W.H, d = H.data(), r = this.rec;
    if (!d || !r || r.got || d.equip.main) return;
    const uid = H.addItem('start.gaolers_mace', d.level, 'Out of his hand');
    if (!uid) return;
    d.equip.main = uid;
    H.recompute();
    H.touch();
  }

  /** The fight in the dungeon is won. */
  won(): void { const k = this.W.person(this.keeper); if (!k || k.death || k.health.hp <= 0.12) this.mace(); this.gaoler = 'home'; this.doze = 0; const r = this.rec; if (r && this.outside()) { r.loose = true; this.W.touch(); } }

  /** Is he on the free side of his bars? */
  private outside(): boolean {
    const b = this.W.body(), door = this.W.mark(`door${this.rec?.cell ?? 0}`), cell = this.W.mark(`cell${this.rec?.cell ?? 0}`);
    if (!b || !door || !cell) return false;
    const dx = cell.wx - door.wx, dz = cell.wz - door.wz, len = Math.hypot(dx, dz) || 1;
    // along the way in: the bars are 0.75 m beyond the mark of the door
    return ((b.x - door.wx) * dx + (b.z - door.wz) * dz) / len < 0.55 || Math.hypot(b.x - cell.wx, b.z - cell.wz) > 5.2;
  }

  // ---- the step ----

  private get keeper(): PersonId { return this.W.gaol()?.men[0] ?? 0; }

  step(dt: number): void {
    this.clock += dt;
    const { W } = this, r = this.rec, g = W.gaol(), Z = W.zone;
    if (!r || !g || !Z) return;
    if (!r.loose && this.outside()) { r.loose = true; W.touch(); }
    const id = this.keeper, a = W.person(id) ? Z.agent(id) : null;
    if (!a || W.fighting(id)) { if (this.gaoler !== 'asleep') this.gaoler = 'home'; return; }
    const by = (mark: string, d: number): boolean => { const m = W.mark(mark); return !!m && Math.hypot(a.x - m.wx, a.z - m.wz) < d; };
    const go = (mark: string): void => { const m = W.mark(mark)!; Z.command(id, { kind: 'goto', x: m.wx, z: m.wz }); };
    const face = (): void => { Z.command(id, { kind: 'perform', anim: 'idle', mainHand: 'mace', seconds: 60 }); };
    switch (this.gaoler) {
      case 'coming':
        if (by('door0', 1.0) || (this.clock > this.until && by('door0', 3))) { this.gaoler = 'here'; face(); this.asked = 'gaoler'; this.line = this.greeting(r); W.ask(); } else if (this.clock > this.until) { go('door0'); this.until = this.clock + 8; }
        break;
      case 'here': if (this.asked !== 'gaoler' && this.asked !== 'terms' && this.asked !== 'oath') { this.gaoler = 'going'; go('table'); this.until = this.clock + 14; } break;
      case 'going': if (by('table', 0.9) || this.clock > this.until) { this.gaoler = 'home'; Z.command(id, { kind: 'perform', anim: 'sit', seconds: 1e7 }); } break;
      case 'in':
        if (by('cell0', 1.5) || this.clock > this.until) { this.gaoler = 'over'; this.until = this.clock + LOOKS; Z.command(id, { kind: 'perform', anim: 'kneel', seconds: 60 }); Z.say(id, 'Up. Let me look at your tongue.', 4); W.H.notify('info', 'He is bending over you, and the door is open behind him.'); }
        break;
      case 'over':
        if (this.clock > this.until) { Z.say(id, 'There is nothing the matter with you but idleness.', 4); r.tries.fever = (r.tries.fever ?? 0) + 1; this.sulks = this.clock + SULKS; this.gaoler = 'going'; go('table'); this.until = this.clock + 14; }
        break;
      case 'asleep': break;
      case 'home': break;
    }
  }

  private greeting(r: Bound): string {
    const n = Object.values(r.tries).reduce((s, v) => s + v, 0);
    return n === 0 ? '"You have a voice, then. What is it? If it is about the soup, it is soup."'
      : n < 3 ? '"You again. I had just sat down."' : '"If this is another of your stories, I have heard better ones, and from better liars."';
  }

  // ---- what is said ----

  /** How likely each trick is to work, 0..1. */
  odds(what: 'fever' | 'dice' | 'gold'): number {
    const d = this.W.H.data(), r = this.rec;
    if (!d || !r) return 0;
    const knows = r.told?.gaoler ? 0.3 : 0, stale = 0.14 * (r.tries[what] ?? 0), thief = d.cls === 'thief' ? 0.12 : 0;
    if (what === 'fever') return clamp(0.42 + knows + thief - stale, 0.12, 0.9);
    if (what === 'dice') return clamp(0.4 + knows * 0.6 + thief * 1.4 - stale * 0.4, 0.2, 0.85);
    return clamp(0.2 + d.renown / 260 + ((d.held?.length ?? 0) > 0 ? 0.2 : 0) + knows * 0.5 - stale, 0.08, 0.88);
  }
  /** What the lord of the place wants for him. */
  terms(): Terms | null { const r = this.rec; return r ? terms(this.W.H, r.sid, r.kept.money) : null; }
  /** Out by the front door, with everything that is his. */
  private release(how: 'paid' | 'sworn'): void {
    const r = this.rec!, g = this.W.gaol();
    r.quit = how; r.owes = 0;
    if (g) g.open |= 1;
    this.W.leave('up');
  }
  private price(): number { return 60 + 12 * (this.W.H.data()?.level ?? 1); }

  meeting(): Meeting | null {
    const { W } = this, g = W.gaol(), r = this.rec;
    if (!this.asked || !g || !r) return null;
    const pc = (n: number): string => (n > 0.7 ? 'He will likely believe it' : n > 0.45 ? 'It may work' : n > 0.25 ? 'A poor chance' : 'He has heard it before');
    if (this.asked === 'wake') return { key: 'wake', title: 'Behind bars', who: `Under ${this.name()}`, icon: 'lock', line: this.line, options: [{ id: 'up', label: 'Sit up', detail: 'Call the gaoler at the bars, speak to whoever is tapping on the wall, look at the stones', enabled: true, tone: 'primary' }] };
    if (this.asked === 'gaoler') {
      const p = W.person(this.keeper);
      return {
        key: `gaoler:${this.line.length}`, title: 'The gaoler', who: p ? fullName(p) : '', icon: 'key', line: this.line,
        options: [
          { id: 'fever', label: '"I am burning. There is something wrong with me."', detail: `He would have to come in and look. ${pc(this.odds('fever'))}`, enabled: true, tone: 'primary' },
          { id: 'dice', label: '"I will play you for a jug of that wine."', detail: `Through the bars. ${pc(this.odds('dice'))}`, enabled: true },
          { id: 'gold', label: `"${formatMoney(this.price())}, the day I am home, if you forget to turn that key."`, detail: pc(this.odds('gold')), enabled: !r.owes, reason: 'He has your promise already.' },
          { id: 'terms', label: '"What does your lord want for me?"', detail: 'Silver, or your oath', enabled: true },
          { id: 'anger', label: '"Does your mother know what you do for a living?"', detail: 'He will come in, and not to look at your tongue. You have only your fists', enabled: true, tone: 'danger' },
          { id: 'leave', label: '"Nothing. Go back to your soup."', enabled: true },
        ],
      };
    }
    if (this.asked === 'terms' || this.asked === 'oath') {
      const t = this.terms(), p = W.person(this.keeper), d = W.H.data();
      if (!t || !d) return null;
      const mine = d.liege ? W.sim.state.persons.get(d.liege) : undefined;
      if (this.asked === 'oath') return {
        key: 'oath', title: 'An oath', who: t.name, icon: 'crown',
        line: `They bring you up as far as the stair. ${t.name} looks at your hands before he looks at your face. "Kneel, and say it so that they can hear it at the back."`,
        options: [
          { id: 'swear', label: `Kneel, and swear to ${t.name}`, detail: mine ? `${fullName(mine)} will be your enemy for as long as he lives` : 'You serve nobody now', enabled: true, tone: 'danger' },
          { id: 'back', label: 'Say nothing', detail: 'Back to the straw', enabled: true },
        ],
      };
      return {
        key: 'terms', title: 'What you are worth', who: p ? fullName(p) : '', icon: 'coin', line: this.line,
        options: [
          { id: 'pay', label: `Pay ${formatMoney(t.price)}`, detail: `Out of the ${formatMoney(t.purse)} they took from you. You go free, with your arms`, enabled: !t.noPay, reason: t.noPay && `${t.noPay} It held ${formatMoney(t.purse)}.`, tone: 'primary' },
          { id: 'oath', label: `Swear yourself to ${t.name}`, detail: mine ? `You go free, and leave ${fullName(mine)} for good` : 'You go free, and serve him', enabled: !t.noOath, reason: t.noOath },
          { id: 'back', label: '"I will think about it."', enabled: true },
        ],
      };
    }
    const n = W.person(g.held[1]);
    return {
      key: `next:${this.line.length}`, title: 'Through the wall', who: n ? `${fullName(n)}, ${JOB[n.career] ?? 'a prisoner'}` : '', icon: 'talk', line: this.line,
      options: [
        { id: 'who', label: '"What is the gaoler like?"', detail: r.told?.gaoler ? 'You know this' : undefined, enabled: true, tone: 'primary' },
        { id: 'way', label: '"Has anybody ever got out?"', detail: r.told?.way ? 'You know this' : undefined, enabled: true },
        { id: 'why', label: '"What are you in for?"', enabled: true },
        { id: 'leave', label: '"When I am out, I will open your door."', enabled: true },
      ],
    };
  }

  answer(id: string): { ok: boolean; message: string } | null {
    const { W } = this, H = W.H, g = W.gaol(), r = this.rec, Z = W.zone, asked = this.asked;
    if (!asked || !g || !r || !Z) return null;
    if (asked === 'wake') { this.asked = null; Z.say(g.held[1], 'Psst. You, next door. Are you dead?', 5); return { ok: true, message: 'Everything you had is in the guardroom chest. First, the door.' }; }
    if (asked === 'next') {
      r.told ??= {};
      if (id === 'who') { r.told.gaoler = true; this.line = '"He lost a man to the fever last winter, and they docked him a month for it, so he worries. And he cannot leave dice alone, and he cannot hold his wine. The other three do as he says. The keys never leave his belt, but there is a second ring on a hook by the guardroom fire."'; H.touch(); return { ok: true, message: '' }; }
      if (id === 'way') { r.told.way = true; this.line = W.hasSewer(r.sid) ? '"The one before you worked at the back wall every night. There is a stone loose, low down on the right. He said there was a nail behind it. And past the guardroom there is a room you do not want to be shown, with a drain in the floor, and the drain goes into the sewer, and the sewer goes under the wall."' : '"The one before you worked at the back wall every night. There is a stone loose, low down on the right. He said there was a nail behind it. And there is a room with a rack in it, and a drain in the floor, and I have felt a draught come up that drain. It smells of nettles."'; H.touch(); return { ok: true, message: '' }; }
      if (id === 'why') { this.line = `"${CRIMES[g.crimes[1]]?.line ?? 'Nothing.'} And you?"`; return { ok: true, message: '' }; }
      this.asked = null;
      return { ok: true, message: 'Two knocks on the wall. That is a yes.' };
    }
    if (asked === 'terms' || asked === 'oath') {
      const t = this.terms();
      this.asked = null;
      if (id === 'oath' && t && !t.noOath) { this.asked = 'oath'; return { ok: true, message: '' }; }
      if (id === 'pay' && t && !t.noPay) {
        r.kept.money -= t.price;
        this.release('paid');
        return { ok: true, message: `${formatMoney(t.price)}, and you are nobody's guest.` };
      }
      if (id === 'swear' && t && !t.noOath) {
        const was = turnCoat(H, t.lord, (sid, by, why) => W.sim.services.standing?.change(sid, by, why));
        if (was === null) return { ok: false, message: 'He has changed his mind.' };
        this.release('sworn');
        if (was) H.notify('danger', `${was} will hear of it before the week is out. Watch the roads.`);
        return { ok: true, message: `You are ${t.name}'s man now, and ${this.W.sim.world.settlements[H.data()!.home]?.name ?? 'his seat'} is your home.` };
      }
      return { ok: true, message: 'The straw is where you left it.' };
    }
    this.asked = null;
    const man = this.keeper, say = (t: string): void => Z.say(man, t, 5);
    const failed = (what: string, text: string): { ok: boolean; message: string } => { r.tries[what] = (r.tries[what] ?? 0) + 1; this.sulks = this.clock + SULKS; H.touch(); return { ok: false, message: text }; };
    const luck = (what: 'fever' | 'dice' | 'gold'): boolean => this.rng().chance(this.odds(what));
    switch (id) {
      case 'fever': {
        if (!luck('fever')) { say('Then burn quietly.'); return failed('fever', 'He does not even take out the key.'); }
        say('Not again. Lie still. I am coming in.');
        const m = W.mark('cell0')!;
        this.gaoler = 'in'; this.until = this.clock + 9;
        Z.command(man, { kind: 'goto', x: m.wx, z: m.wz });
        return { ok: true, message: 'He is looking for the key. Let him come right in.' };
      }
      case 'dice': {
        if (!luck('dice')) { say('Six and six. That is your blanket.'); return failed('dice', 'His dice are his own, and they know him.'); }
        say('How did you… all right. All right! Here. We will share it.');
        this.gaoler = 'asleep'; this.doze = man;
        Z.command(man, { kind: 'perform', anim: 'sleep', seconds: 1e7 });
        H.touch();
        return { ok: true, message: 'One jug, then another. He slides down the bars and begins to snore, with the keys at his belt an arm\'s length from you.' };
      }
      case 'gold': {
        if (!luck('gold')) { say('A lord\'s promise. I could paper the wall with them.'); return failed('gold', 'He would rather have a penny in the hand.'); }
        r.owes = this.price();
        g.open |= 1;
        say('I am going to count the barrels. I count very slowly.');
        this.gaoler = 'asleep'; this.doze = man;
        const m = W.mark('rack')!;
        Z.command(man, { kind: 'goto', x: m.wx, z: m.wz });
        H.touch();
        return { ok: true, message: 'He turns the key the wrong way, looks at the ceiling, and walks off. The others know nothing about it.' };
      }
      case 'terms': {
        const t = this.terms();
        if (!t) return { ok: false, message: 'He does not know.' };
        this.asked = 'terms';
        this.line = `"${formatMoney(t.price)}. He has it written down. ${t.noPay ? 'I counted your purse myself, and you are not going to like the difference. ' : ''}${t.noOath ? 'There is no other way that I know of' : 'Or you go down on one knee. He is short of people who are hard to kill'}."`;
        return { ok: true, message: '' };
      }
      case 'anger': {
        say('What did you say?');
        g.open |= 1; r.loose = true;
        W.rouse(man, 'What did you say about my mother?', false);
        W.hear(QUIET);
        return { ok: true, message: 'The key turns. He has a mace, and you have your two hands: step inside his swing.' };
      }
      default: return { ok: true, message: 'He goes back to his soup.' };
    }
  }

  // ---- what is at hand ----

  near(at: (code: number, mark: string, label: string, first?: boolean) => void): void {
    const r = this.rec, g = this.W.gaol();
    if (!r || !g) return;
    if (this.gaoler === 'asleep' && this.doze && !g.keys && !(g.open & 1)) at(T.belt, 'door0', 'The keys at his belt', true);
    if (r.loose) return;
    if (!(g.open & 1)) at(T.call, 'bars0', 'The bars of your cell');
    if (this.W.person(g.held[1])) at(T.wall, 'wall', 'Somebody is tapping on the wall');
    if (!r.nail) at(T.stone, 'stone', (r.stone ?? 0) > 0 ? 'The loose stone' : r.told?.way ? 'A loose stone, low down on the right' : 'The wall of your cell');
  }

  onThing(c: number, opt: (o: Give) => void): boolean {
    const r = this.rec, g = this.W.gaol(), d = this.W.H.data();
    if (!r || !g || !d) return false;
    if (c === T.belt) { opt({ id: 'below.belt', label: 'Reach through and lift the keys', seconds: 2, anim: 'kneel', range: 3.4, priority: 99 }); return true; }
    if (c === T.call) {
      if (g.keys) opt({ id: 'below.turn', label: 'Turn the key in your own door', seconds: 1.2, anim: 'work_lift', priority: 99 });
      if (r.nail) opt({ id: 'below.nail', label: 'Try the nail in the lock', seconds: 4, anim: 'kneel', priority: 97, preview: d.cls === 'thief' ? 'You have opened better locks with worse' : 'It may take a try or two' });
      const busy = this.gaoler !== 'home', sulk = this.clock < this.sulks;
      opt({ id: 'below.call', label: 'Call the gaoler', category: 'talk', priority: 80, enabled: !busy && !sulk && !!this.W.zone?.agent(this.keeper), reason: busy ? 'He is on his way.' : sulk ? 'He is not coming, just now. Give him a little time.' : 'Nobody answers.' });
      return true;
    }
    if (c === T.wall) { opt({ id: 'below.next', label: 'Talk through the wall', category: 'talk', priority: 85 }); return true; }
    if (c === T.stone) { opt({ id: 'below.stone', label: (r.stone ?? 0) > 0 ? 'Work at the loose stone' : 'Feel along the stones', seconds: 3.5, anim: 'kneel', priority: 85, preview: (r.stone ?? 0) > 0 ? `It has moved (${r.stone} of ${STONE})` : undefined }); return true; }
    if (c === T.chest && !r.got) { opt({ id: 'below.gear', label: 'Take back what is yours', seconds: 2, anim: 'kneel', priority: 99, preview: 'Your arms, your armor, your purse and your pack' }); return true; }
    return false;
  }

  complete(o: ActionOption): ActionOutcome | null {
    const { W } = this, H = W.H, r = this.rec, g = W.gaol(), Z = W.zone, d = H.data();
    if (!r || !g || !Z || !d) return null;
    switch (o.id) {
      case 'below.call': {
        const m = W.mark('door0')!;
        this.gaoler = 'coming'; this.until = this.clock + 12;
        Z.say(this.keeper, 'All right, all right!', 3);
        Z.command(this.keeper, { kind: 'goto', x: m.wx, z: m.wz });
        return { ok: true, message: 'You rattle the bars. A stool scrapes in the guardroom.' };
      }
      case 'below.next': {
        const n = W.person(g.held[1]);
        this.asked = 'next';
        this.line = r.told ? '"Still there?"' : `"New, are you? I am ${n?.first ?? 'nobody'}. I have been here since the harvest. The one after the last one, I mean."`;
        W.ask();
        return { ok: true };
      }
      case 'below.stone': {
        r.stone = (r.stone ?? 0) + 1;
        H.touch();
        if (r.stone < STONE) return { ok: true, message: r.stone === 1 ? 'Low down on the right one of them moves under your hand.' : 'Mortar runs out like sand. Nearly.' };
        r.nail = true;
        return { ok: true, message: 'The stone comes out into your lap. Behind it somebody has left a nail as long as your hand, bent at the end, and polished by use.' };
      }
      case 'below.nail': {
        if (this.rng().chance(d.cls === 'thief' ? 0.92 : 0.5)) { g.open |= 1; r.loose = true; Z.doorBook?.pass(Z.below!.id, 0, 5); H.touch(); return { ok: true, message: 'Something in the lock gives a small, tired click. The door is open. Softly, now.' }; }
        return { ok: false, message: 'It slips. Nobody heard. Again.' };
      }
      case 'below.belt': {
        W.takeKeys('Two fingers, through the bars, and the ring comes away in your hand. He turns over, and goes on snoring.');
        return { ok: true };
      }
      case 'below.turn': { g.open |= 1; r.loose = true; Z.doorBook?.pass(Z.below!.id, 0, 5); H.touch(); return { ok: true, message: 'It is a strange thing, to lock and unlock your own prison. The door is open.' }; }
      case 'below.gear': {
        this.restore();
        r.got = true;
        H.notify('quest', `Your arms, your purse and your boots${r.owes ? `, less the ${formatMoney(r.owes)} you promised the gaoler` : ''}. Now they will have to be civil to you.`);
        W.touch();
        return { ok: true, message: 'It is all here. Somebody has been wearing the boots.' };
      }
      case 'below.jump': {
        g.open |= 1; r.loose = true;
        const p = W.person(this.keeper);
        if (p) { p.health.hp = Math.min(p.health.hp, 0.6); W.sim.state.touch(p); }
        W.rouse(this.keeper, 'You… there is nothing wrong with you!', false);
        W.hear(QUIET);
        this.gaoler = 'home';
        return { ok: true, message: 'You get your hands round his neck before he can stand up.' };
      }
      default: return null;
    }
  }

  /** Something to be done to the gaoler while he bends over the sick man. */
  onPerson(id: PersonId, opt: (o: Give) => void): boolean {
    if (id !== this.keeper || this.gaoler !== 'over' || !this.rec) return false;
    opt({ id: 'below.jump', label: 'Take him by the throat', category: 'combat', seconds: 0.5, anim: 'attack_thrust', range: 3, priority: 99, preview: 'Now, while he bends down' });
    return true;
  }
}
