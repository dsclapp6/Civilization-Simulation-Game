// The Hero page (docs/HERO.md), U in a hero run: the hero himself (level, experience, stats, skills in hand, his lord and his
// leave), his gear and pack, the class tree, the upgrades money buys, and his tasks (with what a giver offers when opened from
// "Ask your lord for a mission"). `{ panel: 'ext', name: 'hero', data?: { tab, giver } }`. Changes nothing in the sim but
// through `sim.services.hero`.
import type { HeroRuntime, HeroView, ItemRow } from '../../sim/hero';
import { RARITY_LABEL } from '../../sim/hero/catalog';
import { BEAST_DROPS, FOE_DROPS } from '../../sim/hero/loot';
import { UPGRADES, abilityDef, opensAtLevel, tierLevel, upgradeCost, upgradeLevel } from '../../sim/hero/progress';
import { cannotTake, pathsOf, skillNodes } from '../../sim/hero/skills';
import { heroClothing, heroVisual, sheathOf, type HeroVisual } from '../../sim/hero/visual';
import type { HeldItem, PortraitSpec } from '../../core/view';
import type { GearSlot, HeroTask, Rarity, Stats, StatKey } from '../../sim/hero/types';
import { formatMoney } from '../../sim/money';
import { bar, button, chip, empty, heading, iconButton, tabs } from '../components/widgets';
import { createWindow } from '../components/window';
import { dropOn, pickable } from '../core/barPick';
import { h } from '../core/dom';
import { icon, type IconName } from '../core/icons';
import type { PanelCtx, UiPanel } from '../app/panel';
import { panelOf } from './base';
import { bagView, type BagView } from './inventory';
import { TREE_H, TREE_W, nodeIcon, treeBackdrop, treePlan } from './skillTree';
import { keyLabel } from '../core/controls';
import { registerPanel } from './extRegistry';

export const HERO_PANEL = 'hero';
export type HeroTab = 'story' | 'hero' | 'gear' | 'horse' | 'skills' | 'upgrades' | 'tasks' | 'men' | 'letters' | 'war' | 'bazaar';

export const STAT_LABEL: Record<StatKey, string> = {
  attack: 'Attack', armour: 'Armor', hp: 'Health', stamina: 'Stamina', crit: 'Critical chance', critDmg: 'Critical damage',
  dodge: 'Dodge', accuracy: 'Accuracy', stealth: 'Stealth', backstab: 'Backstab', speed: 'Speed', block: 'Block', thrift: 'Lean living',
  regen: 'Regeneration', multishot: 'Extra arrows', lifesteal: 'Life drain', holy: 'Holy wrath', dread: 'Dread', haggle: 'Haggling',
  learning: 'Learning', carry: 'Pack places',
};
const WHOLE: ReadonlySet<StatKey> = new Set(['attack', 'armour', 'multishot', 'carry']);
const SLOT_LABEL: Record<GearSlot, string> = { main: 'Weapon', off: 'Off hand', head: 'Head', body: 'Body', hands: 'Hands', feet: 'Feet', cloak: 'Cloak', ring: 'Ring', amulet: 'Amulet' };
const SLOT_ICON: Record<GearSlot, IconName> = { main: 'swords', off: 'shield', head: 'helm', body: 'armour', hands: 'hand', feet: 'boot', cloak: 'tunic', ring: 'ring', amulet: 'star' };
const TASK_ICON: Record<HeroTask['what'], IconName> = { clear: 'swords', reach: 'compass', deliver: 'letters', work: 'hammer', fetch: 'bag', conquer: 'castle', scenario: 'flag', relief: 'horse', throne: 'crown', gates: 'door' };

/** "+12 Attack", "+4% Dodge". */
export function statText(k: StatKey, v: number): string {
  const n = WHOLE.has(k) ? Math.round(v) : Math.round(v * 10) / 10;
  return `${n >= 0 ? '+' : ''}${n}${WHOLE.has(k) ? '' : '%'} ${STAT_LABEL[k]}`;
}
export function statsLine(s: Stats, max = 6): string {
  return (Object.entries(s) as Array<[StatKey, number]>).filter(([, v]) => Math.abs(v) >= 0.05).slice(0, max).map(([k, v]) => statText(k, v)).join(' · ');
}

/**
 * A flat figure of the hero in his gear, for when the 3D portrait cannot be drawn (the hero indoors, no renderer): the harness's
 * colour, the helm's outline, the shield in its own shape (round, heater, kite) on the arm or slung behind, the weapon.
 */
export function paperDoll(v: HeroVisual, drawn: boolean): string {
  const gold = '#cda64a', steel = '#9aa3ad', dark = '#2a2622';
  const body = { padded: '#8a7a5a', mail: '#7d858d', coat_of_plates: '#6a3a32', plate: '#b9c1ca', none: '#6a5a46' }[v.armour as string] ?? '#6a5a46';
  const coat = v.surcoat ? '#8a2a26' : body;
  const parts: string[] = [];
  // a cloak behind
  if (v.cloak !== undefined) parts.push(`<path d="M38 52 L26 150 L94 150 L82 52 Z" fill="#${v.cloak.toString(16).padStart(6, '0')}" opacity="0.92"/>`);
  // the shield slung behind (sheathed)
  const shieldPath = (cx: number, cy: number, sc: number): string => {
    const k = v.shield;
    if (k === 'shield_round') return `<circle cx="${cx}" cy="${cy}" r="${17 * sc}"/>`;
    if (k === 'shield_kite') return `<path d="M${cx - 13 * sc} ${cy - 20 * sc} Q${cx} ${cy - 25 * sc} ${cx + 13 * sc} ${cy - 20 * sc} L${cx + 11 * sc} ${cy + 2 * sc} L${cx} ${cy + 34 * sc} L${cx - 11 * sc} ${cy + 2 * sc} Z"/>`;
    return `<path d="M${cx - 15 * sc} ${cy - 17 * sc} L${cx + 15 * sc} ${cy - 17 * sc} L${cx + 15 * sc} ${cy} Q${cx + 13 * sc} ${cy + 16 * sc} ${cx} ${cy + 24 * sc} Q${cx - 13 * sc} ${cy + 16 * sc} ${cx - 15 * sc} ${cy} Z"/>`;
  };
  const rim = v.shieldTier >= 3 ? gold : v.shield === 'shield_round' ? steel : dark;
  const shieldSvg = (cx: number, cy: number, sc: number) => `<g fill="#7a2a26" stroke="${rim}" stroke-width="${v.shieldTier >= 3 ? 3 : 2}">${shieldPath(cx, cy, sc)}</g>`;
  if (!drawn && v.shield !== 'none') parts.push(shieldSvg(60, 78, 1.05));
  if (v.back === 'quiver') parts.push(`<rect x="66" y="40" width="9" height="40" rx="3" transform="rotate(18 70 60)" fill="#5a3a22"/><g stroke="#d8d0c0" stroke-width="2"><line x1="70" y1="36" x2="72" y2="28"/><line x1="74" y1="37" x2="77" y2="30"/></g>`);
  // legs and boots
  parts.push(`<rect x="47" y="112" width="11" height="40" rx="4" fill="${v.armour === 'plate' ? steel : '#4a4238'}"/><rect x="62" y="112" width="11" height="40" rx="4" fill="${v.armour === 'plate' ? steel : '#4a4238'}"/>`);
  parts.push(`<rect x="45" y="${v.boots ? 140 : 148}" width="14" height="${v.boots ? 14 : 6}" rx="3" fill="${dark}"/><rect x="61" y="${v.boots ? 140 : 148}" width="14" height="${v.boots ? 14 : 6}" rx="3" fill="${dark}"/>`);
  // the body, the arms
  parts.push(`<path d="M42 50 Q60 44 78 50 L80 118 L40 118 Z" fill="${coat}"/>`);
  if (v.surcoat) parts.push(`<path d="M52 58 L68 58 L68 64 L64 64 L64 84 L56 84 L56 64 L52 64 Z" fill="${gold}" opacity="0.8"/>`);
  parts.push(`<rect x="31" y="52" width="10" height="44" rx="5" fill="${body}"/><rect x="79" y="52" width="10" height="44" rx="5" fill="${body}"/>`);
  // the head and the helm or hood
  parts.push(`<circle cx="60" cy="34" r="11" fill="#d9b38c"/>`);
  const helm = v.helmet as string;
  if (helm === 'great_helm') parts.push(`<rect x="48" y="21" width="24" height="27" rx="4" fill="${steel}"/><rect x="51" y="31" width="18" height="2.5" fill="${dark}"/>`);
  else if (helm === 'bascinet') parts.push(`<path d="M48 40 Q48 14 60 18 Q72 14 72 40 Z" fill="${steel}"/>`);
  else if (helm === 'kettle') parts.push(`<path d="M44 32 L76 32 L70 28 Q60 16 50 28 Z" fill="${steel}"/>`);
  else if (helm === 'cap' || helm === 'nasal') parts.push(`<path d="M49 32 Q49 19 60 19 Q71 19 71 32 Z" fill="${steel}"/>${helm === 'nasal' ? `<rect x="58.8" y="30" width="2.4" height="10" fill="${steel}"/>` : ''}`);
  else if (v.hood) parts.push(`<path d="M46 40 Q46 16 60 18 Q74 16 74 40 L70 46 L50 46 Z" fill="#${(v.cloak ?? 0x41602c).toString(16).padStart(6, '0')}"/>`);
  // the weapon: in the right hand (screen left) when drawn, else at the hip or on the back
  const wood = v.weaponTier < 0;
  const wc = wood ? '#a5794a' : v.weaponTier >= 4 ? '#e2e9f2' : '#c8ced6', hilt = wood ? '#8a6238' : v.weaponTier >= 3 ? gold : steel;
  const m = v.main as string;
  if (m !== 'none') {
    if (drawn) {
      if (m === 'longbow' || m === 'shortbow') parts.push(`<path d="M30 ${m === 'longbow' ? 30 : 48} Q14 74 30 ${m === 'longbow' ? 128 : 108}" fill="none" stroke="#a47a44" stroke-width="3"/><line x1="30" y1="${m === 'longbow' ? 30 : 48}" x2="30" y2="${m === 'longbow' ? 128 : 108}" stroke="#e8e0c8"/>`);
      else if (m === 'spear' || m === 'bill' || m === 'lance') parts.push(`<line x1="34" y1="150" x2="34" y2="10" stroke="#7a5a3a" stroke-width="3"/><path d="M31 14 L34 0 L37 14 Z" fill="${wc}"/>`);
      else if (m === 'mace' || m === 'hammer' || m === 'war_axe') parts.push(`<line x1="34" y1="98" x2="34" y2="58" stroke="#5a3a22" stroke-width="3"/><circle cx="34" cy="56" r="6" fill="${wc}"/>`);
      else if (m === 'crossbow') parts.push(`<rect x="24" y="70" width="6" height="34" fill="#6a4a2a"/><line x1="14" y1="72" x2="40" y2="72" stroke="${steel}" stroke-width="3"/>`);
      else { const len = m === 'longsword' ? 62 : m === 'dagger' ? 22 : 48; parts.push(`<line x1="36" y1="96" x2="36" y2="${96 - len}" stroke="${wc}" stroke-width="3.5"/><line x1="30" y1="96" x2="42" y2="96" stroke="${hilt}" stroke-width="3"/><line x1="36" y1="96" x2="36" y2="104" stroke="#3a2a1c" stroke-width="3"/>`); }
    } else {
      const place = sheathOf(v.main);
      if (place === 'hip') parts.push(m === 'dagger' ? `<line x1="45" y1="104" x2="41" y2="122" stroke="#3e2a1c" stroke-width="4"/>` : `<line x1="76" y1="104" x2="92" y2="146" stroke="#3e2a1c" stroke-width="4.5"/><line x1="73" y1="98" x2="76" y2="104" stroke="${hilt}" stroke-width="4"/>`);
      else if (place === 'back') parts.push(`<line x1="34" y1="128" x2="88" y2="28" stroke="#7a5a3a" stroke-width="3" opacity="0.9"/>`);
    }
  }
  // the shield on the left arm (screen right) when drawn
  if (drawn && v.shield !== 'none') parts.push(shieldSvg(88, 80, 0.95));
  return `<svg viewBox="0 0 120 160" width="100%" height="100%" role="img" aria-label="Your hero in his gear">${parts.join('')}</svg>`;
}

const rarityChip = (r: Rarity): HTMLElement => h('span.mu-hero-rar', { class: r }, RARITY_LABEL[r]);

const sinceWord = (days: number): string => (days < 1 ? 'Today' : days < 2 ? 'Yesterday' : `${Math.floor(days)} days ago`);

export function heroPanel(ctx: PanelCtx, req: { data?: unknown }): UiPanel {
  const sim = ctx.sim;
  const hero = sim.services.hero as HeroRuntime | undefined;
  const want = (req.data as { tab?: HeroTab; giver?: number } | undefined) ?? {};
  let tab: HeroTab = want.tab ?? (hero?.view()?.story?.scene ? 'story' : 'hero');
  let giver = want.giver ?? 0;
  let bagFilter: 'all' | GearSlot = 'all';
  let goods: BagView | null = null;
  /** The skill whose words are shown beside the tree. */
  let skillSel = '';
  const win = createWindow({ title: 'Hero', subtitle: 'The story, level, gear and bag, skills and tasks', icon: 'swords', size: 'xl', tall: true, onClose: () => ctx.close() });
  const content = h('div.mu-scroll.mu-hero', null);
  const note = h('p.mu-small.mu-hero-note');
  const head = h('div.mu-hero-head');

  const say = (r: { ok: boolean; reason?: string; message?: string }): void => {
    note.textContent = r.ok ? (r.message ?? 'Done.') : (r.reason ?? 'Not now.');
    note.style.color = r.ok ? 'var(--green)' : 'var(--vermilion)';
    render();
  };

  /** The next level that opens something, and what. */
  const nextOpens = (level: number): HTMLElement | null => {
    for (let l = level + 1; l <= 40; l++) { const o = opensAtLevel(l); if (o.length) return h('div.mu-small.mu-dim', null, `Level ${l}: ${o.join('; ')}`); }
    return null;
  };

  const headRow = (v: HeroView): HTMLElement[] => {
    const xp = bar('gold', v.next ? v.xp / v.next : 1, { thin: true });
    return [
      h('div.mu-row.mu-gap-6', null,
        h('span.mu-hero-lvl', null, String(v.level)),
        h('div.mu-grow', null,
          h('div', null, h('b', null, `${v.className}, level ${v.level}`), v.peak ? h('span.mu-dim.mu-small', null, ` · ${pathsOf(v.cls).find((p) => p.id === v.peak)?.name ?? ''}`) : null),
          xp.el,
          h('div.mu-row.mu-gap-6.mu-hero-xpline', null, h('span.mu-small.mu-dim', null, v.level >= 40 ? 'The highest level' : `${v.xp} of ${v.next} experience to level ${v.level + 1}`),
            nextOpens(v.level))),
        chip(formatMoney(Math.floor(v.money)), 'gold', 'coin', 'Your purse'),
        chip(`Renown ${v.renown}`, 'lapis', 'star', 'Lords hear of you: others take you into service at 10 + 2 × your level'),
        v.points ? chip(`${v.points} skill point${v.points === 1 ? '' : 's'}`, 'green', 'sparkle') : null),
    ];
  };

  // ---- the hero ----

  const heroTab = (v: HeroView): HTMLElement[] => {
    const m = v.might;
    const out: HTMLElement[] = [];
    const alone = !!v.liege && v.liege.id === sim.state.run.playerId;
    const lord = alone ? h('div', null, 'Lord of ', h('b', null, v.home || 'your lands'), ', and sworn to nobody.') : v.liege
      ? h('div', null, 'Sworn to ', h('b', null, v.liege.name), v.liege.place ? ` of ${v.liege.place}` : '', '.')
      : h('div.mu-bad', null, 'You serve no lord. Swear fealty to one (E on a lord) to have missions, leave and a home.');
    const leave = v.deserter
      ? h('div.mu-bad.mu-bold', null, 'Deserter: your lord\'s men will take up arms against you at home.')
      : alone ? h('div.mu-small', null, 'You come and go as you please.') : v.liege ? h('div.mu-small', null, v.permitTo > sim.absDay ? `You have leave to travel until day ${Math.floor(v.permitTo)}.` : 'No leave to travel: ask your lord before you leave his lands, or be named a deserter.') : null;
    const f = v.fall;
    const fallLine = h('div.mu-small.mu-hero-fall', null,
      h('b', null, 'The price of a fall: '), `a fifth of your purse and a rank of your skills, the blows (damage) first.`,
      f && f.lostRanks ? ` Ranks lost so far: ${f.lostRanks}.` : '',
      f && f.debt ? ` The next ${f.debt === 1 ? 'skill point goes' : `${f.debt} skill points go`} to pay for it.` : '',
      f?.last ? ` Last time (day ${Math.floor(f.last.day)}): ${f.last.pence ? `${formatMoney(f.last.pence)} and ` : ''}${f.last.rank}.` : '');
    out.push(heading('Your service', 'crown'), h('div.mu-card', { style: { padding: '8px 12px' } }, lord, leave, h('div.mu-small.mu-dim', null, `Home: ${v.home || '—'} · ${v.kills} slain · ${v.deaths} fallen`), fallLine));
    if (v.liege && !alone && !v.deserter) out.push(h('div.mu-row.mu-gap-6', { style: { margin: '6px 0' } },
      button('Ask leave to travel', { size: 'small', icon: 'signpost', tip: 'Only in your lord\'s presence: E on him. 8 days.', onClick: () => say({ ok: false, reason: 'Ask him to his face: walk to your lord and press E on him.' }) })));
    const rows: Array<[string, string]> = [
      ['Health', `×${(m.hp).toFixed(2)}`], ['Damage', `×${m.dmg.toFixed(2)}`], ['Damage taken', `×${m.ward.toFixed(2)}`], ['Stamina', `×${m.stamina.toFixed(2)}`],
      ['Critical', `${Math.round(m.crit * 100)}% for +${Math.round(m.critDmg * 100)}%`], ['Dodge', `${Math.round(m.dodge * 100)}%`], ['Block', `×${m.block.toFixed(2)}`],
      ['Aim', `scatter ×${m.scatter.toFixed(2)}`], ['Stealth', `${Math.round(m.stealth * 100)}%`], ['From behind', `×${m.backstab.toFixed(2)}`],
      ['Hunger and thirst', `×${m.thrift.toFixed(2)}`], ['Learning', `×${m.learning.toFixed(2)}`],
    ];
    if (m.multishot) rows.push(['Extra arrows', String(m.multishot)]);
    if (m.lifesteal) rows.push(['Life drain', `${Math.round(m.lifesteal * 100)}%`]);
    if (m.holy) rows.push(['Holy wrath', `+${Math.round(m.holy * 100)}%`]);
    if (m.dread) rows.push(['Dread', `${Math.round(m.dread * 100)}%`]);
    const bl = hero!.blessing?.();
    if (bl) out.push(h('div.mu-card', { style: { padding: '8px 12px' } }, h('b', null, 'Blessed: '), `a saint has an eye on you until ${bl.until - sim.absDay < 0.5 ? 'later today' : 'this time tomorrow'}. It is counted in below.`));
    out.push(heading('What you can do', 'swords'), h('dl.mu-kv.mu-hero-kv', null, rows.flatMap(([a, b]) => [h('dt', null, a), h('dd', null, b)])));
    out.push(heading('Skills in a fight', 'bolt'));
    if (!v.abilities.length) out.push(empty('No skills yet: spend points in the tree (the Skills tab). The first tier of the trunk gives your Q skill.', { icon: 'sparkle' }));
    for (const a of v.abilities) out.push(h('div.mu-prow', null,
      h('span.mu-prow-ico', null, h('b', null, a.key)),
      h('div.mu-prow-main', null, h('div.mu-prow-name', null, h('b', null, a.name), a.ready > 0 ? h('span.mu-dim.mu-small', null, ` · ready in ${Math.ceil(a.ready)} s`) : null), h('div.mu-prow-sub', null, a.desc))));
    // what foes carry (loot.ts FOE_DROPS): the odds of gear, how rare, the purse
    const pct = (x: number): string => `${x < 0.1 && x > 0 ? (x * 100).toFixed(1) : Math.round(x * 100)}%`;
    out.push(heading('What foes carry', 'bag', h('span.mu-small.mu-dim', null, 'Odds of gear on a body, and of a rare piece or better')));
    out.push(h('table.mu-table.mu-small', null,
      h('thead', null, h('tr', null, h('th', null, 'Foe'), h('th', null, 'Gear'), h('th', null, 'Rare+'), h('th', null, 'Legendary'), h('th', null, 'Purse'))),
      h('tbody', null, Object.values(FOE_DROPS).map((f) => {
        const tot = f.rarity.reduce((a, b) => a + b, 0);
        const rare = (f.rarity[2] + f.rarity[3] + f.rarity[4]) / tot;
        return h('tr', null, h('td', null, f.label), h('td', null, pct(f.item)), h('td', null, pct(f.item * rare)), h('td', null, pct(f.item * f.rarity[3] / tot)),
          h('td', null, `${pct(f.purse)} · ${f.coin[0]}–${f.coin[1]}d+`));
      }))));
    out.push(h('div.mu-small.mu-dim', null, `Beasts: ${Object.values(BEAST_DROPS).map((b) => `${b.label.toLowerCase()} — ${b.goods.map((g) => `${g.good === 'hide' ? 'a hide' : 'meat'} ${pct(g.chance)}`).join(', ')}`).join(' · ')}. Chests, armories and your lord's rewards give more and better. Mythic relics lie only in the hidden caches.`));
    return out;
  };

  // ---- gear ----

  const itemLine = (it: ItemRow, buttons: HTMLElement[]): HTMLElement => h('div.mu-prow.mu-hero-item', { class: it.rarity },
    h('span.mu-prow-ico', null, icon(SLOT_ICON[it.slot], 18)),
    h('div.mu-prow-main', null,
      h('div.mu-prow-name', null, h('b', null, it.name), ' ', rarityChip(it.rarity), h('span.mu-dim.mu-small', null, ` · level ${it.level} · ${SLOT_LABEL[it.slot]}`)),
      h('div.mu-prow-sub', null, statsLine(it.stats)),
      it.wear || it.side ? h('div.mu-prow-sub', null, [it.wear ? `${it.wear[0].toUpperCase()}${it.wear.slice(1)}: a smith can mend it.` : '', it.side ? 'A side arm for you: half its weight, and none of your skills go with it.' : ''].filter(Boolean).join(' ')) : null,
      it.made ? h('div.mu-prow-sub.mu-dim', null, it.made) : null,
      it.lore ? h('div.mu-prow-sub.mu-ital', null, it.lore) : null,
      it.cannot ? h('div.mu-prow-sub.mu-bad', null, it.cannot) : null),
    ...buttons);

  // ---- the portrait: the hero in what he wears (docs/HERO.md §Gear on the body) ----
  let pose: 'drawn' | 'sheathed' = 'drawn';
  let turn = 0.55; // a three-quarter view: the shield arm and the sword both show
  let dollSig = '';
  let dollView: HeroView | null = null;
  const dollCanvas = h<HTMLCanvasElement>('canvas.mu-hero-doll-cv', { 'aria-label': 'Your hero in his gear (drag to turn)' });
  const dollSvg = h('div.mu-hero-doll-svg');
  const dollCap = h('div.mu-hero-doll-cap');
  const poseBtn = button('Sheathe', { size: 'small', variant: 'ghost', icon: 'swords', tip: 'Show the weapon at the belt and the shield on the back', onClick: () => {
    pose = pose === 'drawn' ? 'sheathed' : 'drawn';
    poseBtn.lastChild && (poseBtn.lastChild.textContent = pose === 'drawn' ? 'Sheathe' : 'Draw');
    drawDoll(true);
  } });
  const turnBy = (d: number): void => { turn += d; drawDoll(); };
  const dollCard = h('div.mu-hero-doll', null,
    h('div.mu-hero-doll-stage', null, dollCanvas, dollSvg),
    h('div.mu-row.mu-gap-4.mu-hero-doll-bar', null,
      iconButton('chev_left', 'Turn left', () => turnBy(-0.5), { small: true, variant: 'ghost' }),
      poseBtn,
      iconButton('chev_right', 'Turn right', () => turnBy(0.5), { small: true, variant: 'ghost' })),
    dollCap);
  let dragX: number | null = null;
  let dollRaf = 0;
  dollCanvas.addEventListener('pointerdown', (e) => { dragX = e.clientX; dollCanvas.setPointerCapture(e.pointerId); });
  dollCanvas.addEventListener('pointerup', () => { dragX = null; });
  dollCanvas.addEventListener('pointercancel', () => { dragX = null; });
  dollCanvas.addEventListener('pointermove', (e) => {
    if (dragX === null) return;
    turn += (e.clientX - dragX) * 0.012;
    dragX = e.clientX;
    if (!dollRaf) dollRaf = requestAnimationFrame(() => { dollRaf = 0; drawDoll(); });
  });

  // the card's size follows the window: draw again at the new size
  const dollRo = typeof ResizeObserver !== 'undefined'
    ? new ResizeObserver(() => { if (!dollRaf) dollRaf = requestAnimationFrame(() => { dollRaf = 0; drawDoll(); }); })
    : null;
  dollRo?.observe(dollCanvas);

  const SHIELD_NAME: Partial<Record<HeldItem, string>> = { shield_round: 'a round shield', shield_heater: 'a pointed heater shield', shield_kite: 'a long kite shield' };
  const HELD_NAME: Partial<Record<HeldItem, string>> = {
    dagger: 'a dagger', sword: 'an arming sword', longsword: 'a longsword', mace: 'a mace', war_axe: 'an axe', hammer: 'a war hammer', spear: 'a spear',
    bill: 'a bill', longbow: 'a longbow', shortbow: 'a short bow', crossbow: 'a crossbow', lance: 'a lance',
  };
  const TIER_WORD = ['', '', 'studded', 'gilt', 'gilt and bright'];

  /** What the portrait shows, in words (also the fallback's caption). */
  const dollCaption = (vis: HeroVisual): string => {
    const parts: string[] = [];
    if (vis.main !== 'none') {
      const where = pose === 'drawn' ? 'in hand' : sheathOf(vis.main) === 'hip' ? (vis.main === 'dagger' ? 'at the right hip' : 'at the left hip') : 'across the back';
      parts.push(`${HELD_NAME[vis.main] ?? 'a weapon'}${vis.weaponTier >= 3 ? ` (${TIER_WORD[vis.weaponTier]})` : ''} ${where}`);
    }
    if (vis.shield !== 'none') parts.push(`${SHIELD_NAME[vis.shield] ?? 'a shield'}${vis.shieldTier >= 2 ? ` (${TIER_WORD[vis.shieldTier]})` : ''} ${pose === 'drawn' ? 'on the arm' : 'slung on the back'}`);
    if (vis.back === 'quiver') parts.push('a quiver on the back');
    const harness = { padded: 'a padded jack', mail: 'mail', coat_of_plates: 'a coat of plates', plate: 'full plate', none: '' }[vis.armour as string] ?? '';
    if (harness) parts.push(harness);
    const helm = { cap: 'a cap helm', nasal: 'a nasal helm', kettle: 'a kettle hat', bascinet: 'a bascinet', great_helm: 'a great helm', none: '' }[vis.helmet as string] ?? '';
    if (helm) parts.push(helm); else if (vis.hood) parts.push('a hood');
    if (vis.surcoat) parts.push('a surcoat');
    if (vis.cloak !== undefined) parts.push(vis.trim !== undefined ? 'a trimmed cloak' : 'a cloak');
    if (vis.boots) parts.push('boots');
    return parts.length ? `Worn: ${parts.join(' · ')}.` : 'Nothing worn but your own clothes.';
  };

  function dollVisual(v: HeroView): HeroVisual {
    const worn: Partial<Record<GearSlot, string>> = {};
    for (const e of v.equip) if (e.item) worn[e.slot] = e.item.id;
    return heroVisual(v.cls, worn);
  }

  /** Draws the portrait if the gear, the pose or the turn changed (or when forced). */
  function drawDoll(force = false): void {
    const v = dollView;
    if (!v || !dollCard.isConnected) return;
    const vis = dollVisual(v);
    const sig = `${JSON.stringify(vis)}|${pose}|${turn.toFixed(3)}|${dollCanvas.clientWidth}x${dollCanvas.clientHeight}`;
    if (!force && sig === dollSig) return;
    dollSig = sig;
    dollCap.textContent = dollCaption(vis);
    const drawn = pose === 'drawn';
    const helmed = vis.helmet !== 'none';
    const me = ctx.playerId();
    const spec: PortraitSpec = {
      person: me,
      armour: vis.armour, helmet: vis.helmet, clothing: heroClothing(vis, helmed),
      mainHand: drawn ? vis.main : 'none',
      offHand: drawn ? vis.shield : 'none',
      back: drawn ? (vis.back === 'quiver' ? 'quiver' : 'none') : vis.back,
      backShield: !drawn && vis.back === 'shield' ? vis.shield : undefined,
      sheathed: !drawn && vis.main !== 'none' ? vis.main : undefined,
      gearTier: vis.weaponTier < 0 ? -1 : Math.max(vis.weaponTier, vis.shield !== 'none' ? vis.shieldTier : 0),
      anim: 'idle', animTime: 0.3, yaw: turn,
    };
    const ok = ctx.host.renderer()?.portrait?.(dollCanvas, spec) ?? false;
    dollCanvas.style.display = ok ? '' : 'none';
    dollSvg.style.display = ok ? 'none' : '';
    if (!ok) dollSvg.innerHTML = paperDoll(vis, drawn);
  }

  /** The slots round the figure, as they sit on a body: head to foot on the left, what the hands and the throat bear on the right. */
  const LEFT: readonly GearSlot[] = ['head', 'cloak', 'body', 'hands', 'feet'];
  const RIGHT: readonly GearSlot[] = ['amulet', 'main', 'off', 'ring'];
  const slotTile = (v: HeroView, slot: GearSlot): HTMLElement => {
    const it = v.equip.find((e) => e.slot === slot)?.item ?? null;
    const spare = v.bag.filter((i) => !i.equipped && i.slot === slot);
    const better = spare.some((i) => !i.cannot && i.score > (it?.score ?? 0));
    const el = h('button.mu-gslot', { type: 'button', class: `${it ? it.rarity : 'none'}${bagFilter === slot ? ' sel' : ''}`,
      tip: it ? `${it.name}\n${statsLine(it.stats)}` : `${SLOT_LABEL[slot]}: nothing`, 'aria-label': `${SLOT_LABEL[slot]}: ${it?.name ?? 'nothing'}` },
      h('span.mu-gslot-ico', null, icon(SLOT_ICON[slot], 24)),
      h('span.mu-gslot-main', null, h('span.mu-gslot-slot', null, SLOT_LABEL[slot]), h('span.mu-gslot-name', null, it ? it.name : 'Nothing'), it ? h('span.mu-gslot-lvl', null, `Level ${it.level}`) : null),
      better ? h('span.mu-gslot-up', { tip: 'There is a better one in your pack' }, icon('arrow_up', 13)) : null);
    el.addEventListener('click', () => { bagFilter = bagFilter === slot ? 'all' : slot; render(); });
    return el;
  };
  /** What changes if he puts this on instead of what he wears there. */
  const change = (it: ItemRow, worn: ItemRow | null | undefined): HTMLElement | null => {
    const parts: HTMLElement[] = [];
    for (const k of new Set([...Object.keys(it.stats), ...Object.keys(worn?.stats ?? {})]) as Set<StatKey>) {
      const d = Math.round(((it.stats[k] ?? 0) - (worn?.stats[k] ?? 0)) * 10) / 10;
      if (d) parts.push(h('span', { class: d > 0 ? 'mu-good' : 'mu-bad' }, `${d > 0 ? '+' : '−'}${Math.abs(d)} ${STAT_LABEL[k]}`));
    }
    return parts.length ? h('div.mu-prow-sub.mu-gchange', null, ...parts.slice(0, 5)) : null;
  };
  /** The pack is laid out by what a thing is for. */
  const GROUPS: ReadonlyArray<readonly [GearSlot, string]> = [['main', 'Weapons'], ['off', 'Shields and the off hand'], ['body', 'Body armor'], ['head', 'Helmets'], ['hands', 'Gloves'], ['feet', 'Boots'],
    ['cloak', 'Cloaks'], ['ring', 'Rings'], ['amulet', 'Amulets']];

  /** The quick bar's six places: click one, then what goes in it. */
  let barSel = -1;
  const barRows = (): HTMLElement[] => {
    const bar = hero?.bar?.();
    if (!bar?.length) return [];
    const put = (id: string | null): void => { hero!.setBar?.(barSel, id); barSel = -1; render(); };
    const rows: HTMLElement[] = [heading('Keys 1 to 6', 'hand'), h('div.mu-barset', { role: 'group', 'aria-label': 'Quick bar' }, ...bar.map((i, k) => {
      const b = h<HTMLButtonElement>('button.mu-barset-it', { type: 'button', class: barSel === k ? 'sel' : '', 'aria-label': `Place ${k + 1}: ${i?.label ?? 'empty'}` },
        h('span.k', null, String(k + 1)), icon(i?.icon ?? 'plus', 20), h('span.t', null, i?.label ?? 'Empty'));
      dropOn(b, (id) => { hero!.setBar?.(k, id); render(); });
      b.addEventListener('contextmenu', (e) => { e.preventDefault(); hero!.setBar?.(k, ''); render(); });
      b.addEventListener('click', () => { barSel = barSel === k ? -1 : k; render(); });
      return b;
    })), h('div.mu-small.mu-dim.mu-barhint', null, 'Point at anything below and press 1 to 6, or drag it on to a place. Right-click empties one.')];
    if (barSel >= 0) rows.push(h('div.mu-barpick', null, h('span.mu-small.mu-dim', null, `Put in place ${barSel + 1}:`),
      ...(hero!.barChoices?.() ?? []).map((i) => button(`${i.label}${i.n ? ` (${i.n})` : ''}`, { size: 'small', icon: i.icon, variant: 'ghost', onClick: () => put(i.id) })),
      button('Nothing', { size: 'small', icon: 'cross', variant: 'ghost', onClick: () => put('') }),
      button('Let the game choose', { size: 'small', icon: 'sparkle', variant: 'ghost', onClick: () => put(null) })));
    return rows;
  };

  /** The row of a piece of gear can be put under a number, and shows the one it is under. */
  const onKeys = (row: HTMLElement, it: ItemRow): HTMLElement => {
    const id = `${it.slot === 'main' ? 'arm' : it.slot === 'off' && it.stats.block ? 'off' : 'wear'}:${it.uid}`;
    const at = hero?.bar?.().findIndex((b) => b?.id === id) ?? -1;
    if (at >= 0) row.querySelector('.mu-prow-name')?.append(' ', h('span.mu-keychip', { tip: `On key ${at + 1}` }, String(at + 1)));
    return pickable(row, { id: it.cannot ? null : id, label: it.name });
  };

  const gearTab = (v: HeroView): HTMLElement[] => {
    dollView = v;
    const out: HTMLElement[] = [
      h('div.mu-gear', null, h('div.mu-gear-col', null, ...LEFT.map((s) => slotTile(v, s))), dollCard, h('div.mu-gear-col.right', null, ...RIGHT.map((s) => slotTile(v, s)))),
    ];
    out.push(...barRows());
    const sel = bagFilter === 'all' ? null : v.equip.find((e) => e.slot === bagFilter)?.item;
    if (sel) out.push(onKeys(itemLine(sel, [
      ...(v.here.shop === 'smith' ? [button('Reforge', { size: 'small', icon: 'anvil', tip: 'One level up, for silver', onClick: () => say(hero!.reforge(sel.uid)) })] : []),
      button('Take off', { size: 'small', variant: 'ghost', onClick: () => say(hero!.unequip(sel.slot)) })]), sel));
    const spare = v.bag.filter((i) => !i.equipped);
    const chips = h('div.mu-gfilter', { role: 'group', 'aria-label': 'Show' }, ...([['all', 'Everything'], ...GROUPS] as ReadonlyArray<readonly ['all' | GearSlot, string]>).map(([id, name]) => {
      const n = id === 'all' ? spare.length : spare.filter((i) => i.slot === id).length;
      const b = h('button.mu-gchip', { type: 'button', class: bagFilter === id ? 'sel' : n ? '' : 'none', tip: name, 'aria-label': `${name}: ${n}` }, icon(id === 'all' ? 'bag' : SLOT_ICON[id], 16), h('span.mu-num', null, String(n)));
      b.addEventListener('click', () => { bagFilter = id; render(); });
      return b;
    }));
    out.push(heading(`Arms and armor in your pack (${v.bag.length} of ${v.bagCap})`, 'armour', chips));
    if (!spare.some((i) => bagFilter === 'all' || i.slot === bagFilter)) out.push(empty(bagFilter === 'all' ? 'Nothing but what you wear. Men you beat, chests, armories and your lord\'s rewards fill it.' : 'Nothing of that kind in your pack.', { icon: 'bag' }));
    for (const [slot, name] of GROUPS) {
      if (bagFilter !== 'all' && bagFilter !== slot) continue;
      const items = spare.filter((i) => i.slot === slot).sort((a, b) => b.score - a.score);
      if (!items.length) continue;
      out.push(h('div.mu-ggroup', null, icon(SLOT_ICON[slot], 14), name));
      const worn = v.equip.find((e) => e.slot === slot)?.item;
      for (const it of items) {
        const row = itemLine(it, [
          it.score > (worn?.score ?? 0) && !it.cannot ? chip('better', 'green', 'arrow_up') : null,
          button('Wear', { size: 'small', icon: 'check', disabled: !!it.cannot, tip: it.cannot ?? 'Take it up', onClick: () => say(hero!.equip(it.uid)) }),
          button(`Sell ${formatMoney(Math.round(it.value * (v.might.sell ?? 1)))}`, { size: 'small', icon: 'coin', disabled: !v.here.shop || it.rarity === 'mythic', tip: v.here.shop ? 'Over this counter' : 'In the bazaar of a town, or to a smith', onClick: () => say(hero!.sell(it.uid)) }),
          v.here.shop === 'smith' ? button('Reforge', { size: 'small', icon: 'anvil', tip: 'One level up, for silver', onClick: () => say(hero!.reforge(it.uid)) }) : null,
          button('', { size: 'small', icon: 'cross', class: 'icon', variant: 'ghost', disabled: it.rarity === 'mythic' || it.rarity === 'legendary', tip: 'Take it apart for its iron, leather and cloth', onClick: () => say(hero!.salvage(it.uid)) }),
        ].filter((x): x is HTMLElement => !!x));
        const d = change(it, worn);
        if (d) row.querySelector('.mu-prow-main')?.append(d);
        out.push(onKeys(row, it));
      }
    }
    goods ??= bagView(ctx, { inside: true });
    goods.render();
    out.push(heading('Food and goods', 'bag'), goods.el);
    return out;
  };

  // ---- the horse (docs/HERO.md §Your horse) ----

  const HARNESS_ICON = { armor: 'armour', saddle: 'horse', bags: 'bag' } as const;
  const horseTab = (v: HeroView): HTMLElement[] => {
    const q = v.horse, out: HTMLElement[] = [];
    if (!q) return [empty('You have no horse.', { icon: 'horse' })];
    const row = (ic: 'armour' | 'horse' | 'bag', name: string, facts: string, about: string, side: Array<HTMLElement | null>, bad?: string | null): HTMLElement => h('div.mu-prow', null,
      h('span.mu-prow-ico', null, icon(ic, 18)),
      h('div.mu-prow-main', null, h('div.mu-prow-name', null, h('b', null, name)), facts ? h('div.mu-prow-sub', null, facts) : null, h('div.mu-prow-sub.mu-dim', null, about), bad ? h('div.mu-prow-sub.mu-bad', null, bad) : null),
      ...side.filter((x): x is HTMLElement => !!x));
    const cap = (s: string): string => s[0].toUpperCase() + s.slice(1);
    if (q.name) {
      out.push(row('horse', cap(q.name), `${q.hp} health · ${q.pace}% speed`, cap(q.about), []));
      out.push(h('div.mu-ggroup', null, q.slots.map((s) => `${s.label}: ${s.item ? s.item.toLowerCase() : 'none'}`).join('  ·  ')));
      if (q.own.length) out.push(heading('Her harness', 'armour'));
      for (const it of q.own) out.push(row(HARNESS_ICON[it.slot], it.name, it.facts, cap(it.about), [it.on ? chip('on her', 'green', 'check') : null,
        button(it.on ? 'Take off' : 'Put on', { size: 'small', variant: it.on ? 'ghost' : undefined, onClick: () => say(hero!.wearHarness(it.id)) })]));
    } else out.push(empty('You have no horse.', { icon: 'horse' }));
    const shop = q.shop;
    if (!shop) { out.push(h('div.mu-small.mu-dim', null, 'A stable keeper sells horses, armor for them, saddles and bags.')); return out; }
    if (shop.harness.length) out.push(heading(`Harness for sale in ${shop.name}`, 'coin'));
    for (const it of shop.harness) out.push(row(HARNESS_ICON[it.slot], it.name, it.facts, cap(it.about), [button(formatMoney(it.price), { size: 'small', icon: 'coin', disabled: !!it.why, tip: it.why ?? 'Buy it and put it on her', onClick: () => say(hero!.buyHarness(it.id)) })], it.why));
    if (shop.horses.length) out.push(heading(`Horses for sale in ${shop.name}`, 'horse'));
    for (const it of shop.horses) out.push(row('horse', cap(it.name), it.facts, cap(it.about), [button(formatMoney(it.price), { size: 'small', icon: 'coin', disabled: !!it.why, tip: it.why ?? 'Your old horse goes in part payment', onClick: () => say(hero!.buyMount(it.tier)) })], it.why));
    return out;
  };

  // ---- skills ----

  const skillsTab = (v: HeroView): HTMLElement[] => {
    const nodes = skillNodes(v.cls), paths = pathsOf(v.cls), plan = treePlan(nodes, paths);
    const holder = { cls: v.cls, level: v.level, points: v.points, skills: v.skills, peak: v.peak };
    const rank = (id: string): number => v.skills[id] ?? 0;
    if (!nodes.some((n) => n.id === skillSel)) skillSel = (nodes.find((n) => !cannotTake(holder, n.id)) ?? nodes[0]).id;
    const pct = (x: number, of: number): string => `${(x / of * 100).toFixed(2)}%`;
    const art = h('div.mu-stree-art');
    art.innerHTML = `<svg viewBox="0 0 ${TREE_W} ${TREE_H}" aria-hidden="true">${treeBackdrop(v.cls, plan, (id) => rank(id) > 0, (p) => !v.peak || v.peak === p, v.level)}</svg>`;
    const stage = h('div.mu-stree', null, art);
    for (const s of plan.spots) {
      const n = nodes.find((x) => x.id === s.id)!, r = rank(n.id), full = r >= n.ranks, why = full ? null : cannotTake(holder, n.id);
      const early = v.level < tierLevel(n.tier), shut = n.tier >= 3 && !!v.peak && v.peak !== n.path;
      const el = h('button.mu-tnode', { type: 'button', 'aria-label': `${n.name}, ${r} of ${n.ranks}`,
        class: `${full ? 'full' : r > 0 ? 'some' : ''}${!why && !full ? ' can' : ''}${why && !r ? ' locked' : ''}${shut ? ' shut' : ''}${n.ability ? ' ability' : ''}${n.tier === 6 ? ' crown' : ''}${skillSel === n.id ? ' sel' : ''}`,
        style: { left: pct(s.x, TREE_W), top: pct(s.y, TREE_H), width: pct(s.r * 2, TREE_W) } },
        h('span.mu-tnode-disc', null, icon(nodeIcon(n), 19)),
        early && !r ? h('span.mu-tnode-lock', null, icon('lock', 9), String(tierLevel(n.tier))) : h('span.mu-tnode-rank', null, `${r}/${n.ranks}`),
        h('span.mu-tnode-name', null, n.name));
      el.addEventListener('click', () => { skillSel = n.id; render(); });
      el.addEventListener('dblclick', () => { if (!cannotTake(holder, n.id)) say(hero!.learn(n.id)); });
      stage.append(el);
    }
    for (const c of plan.lanes) stage.append(h('span.mu-stree-head', { class: v.peak && v.peak !== c.path ? 'shut' : '', style: { left: pct(c.x, TREE_W), top: pct(c.y, TREE_H) } }, paths.find((p) => p.id === c.path)!.name));
    // the words of the one looked at
    const n = nodes.find((x) => x.id === skillSel)!, r = rank(n.id), full = r >= n.ranks, why = full ? null : cannotTake(holder, n.id);
    const ab = n.ability ? abilityDef(n.ability) : undefined, path = paths.find((p) => p.id === n.path);
    const side = h('div.mu-stree-side', null,
      h('div.mu-stree-pts', null, h('b', null, String(v.points)), h('span', null, v.points === 1 ? 'point to spend' : 'points to spend')),
      h('div.mu-stree-card', null,
        h('div.mu-small.mu-dim', null, path ? `${path.name} · ${n.tier === 6 ? 'crown' : n.tier === 5 ? 'mastery' : n.tier === 4 ? 'peak' : `tier ${n.tier}`}` : 'Basics'),
        h('h4', null, n.name), h('div.mu-stree-pips', null, ...Array.from({ length: n.ranks }, (_, i) => h('i', { class: i < r ? 'on' : '' }))),
        h('p', null, n.desc.replace(/^[A-Z]: /, '').replace(/^./, (c) => c.toUpperCase())),
        ab ? h('p.mu-small', null, h('b', null, `${ab.name}: `), ab.desc) : null,
        Object.keys(n.per).length ? h('p.mu-small.mu-ink2', null, `${n.ranks > 1 ? 'Each rank: ' : ''}${statsLine(n.per)}`) : null,
        button(full ? 'Mastered' : r ? 'Learn another rank' : 'Learn', { icon: full ? 'check' : why ? 'lock' : 'sparkle', variant: 'primary', disabled: !!why || full, onClick: () => say(hero!.learn(n.id)) }),
        why ? h('p.mu-small.mu-bad', null, why) : null),
      path ? h('p.mu-small.mu-dim.mu-ital', null, path.blurb) : null,
      h('p.mu-small.mu-dim', null, v.peak ? `You follow the ${paths.find((p) => p.id === v.peak)?.name} path: the others are closed from tier 3 on.` : 'Tiers 1 and 2 of every path are open to you. From tier 3 on you follow one path only.'),
      button('Unlearn everything', { size: 'small', icon: 'refresh', variant: 'ghost', disabled: !v.here.abbey, tip: v.here.abbey ? 'A night\'s vigil, 160 coins a level' : 'At a church or an abbey, 160 coins a level', onClick: () => say(hero!.respec()) }));
    return [h('div.mu-streewrap', null, h('div.mu-stree-main', null, stage), side)];
  };

  // ---- upgrades ----

  const upgradesTab = (v: HeroView): HTMLElement[] => {
    const out: HTMLElement[] = [h('p.mu-small.mu-ink2', null, `Money spent on yourself: a master at arms, a physician, a better saddle. Bought in any village or town${v.here.settlement < 0 ? ' — you are in the wild now' : ` (you are at ${v.here.name})`}.`)];
    for (const u of UPGRADES) {
      const r = v.upgrades[u.id] ?? 0;
      const cost = Math.round(upgradeCost(u, r) * (v.might.buy ?? 1));
      const maxed = r >= u.max, green = !maxed && v.level < upgradeLevel(r);
      out.push(h('div.mu-prow', null,
        h('span.mu-prow-ico', null, icon('trend_up', 18)),
        h('div.mu-prow-main', null,
          h('div.mu-prow-name', null, h('b', null, u.name), h('span.mu-dim.mu-small', null, ` · ${r} of ${u.max}`)),
          h('div.mu-prow-sub', null, `${u.desc} Each rank: ${statsLine(u.per)}.`)),
        button(maxed ? 'Mastered' : green ? `Level ${upgradeLevel(r)}` : `Buy ${formatMoney(cost)}`, { size: 'small', icon: 'coin', variant: 'primary', disabled: maxed || green || v.money < cost || v.here.settlement < 0,
          tip: maxed ? 'Nothing more to learn' : green ? `Taught from level ${upgradeLevel(r)}` : v.money < cost ? 'Not enough money' : v.here.settlement < 0 ? 'In a village or a town' : `Rank ${r + 1}`, onClick: () => say(hero!.buyUpgrade(u.id)) })));
    }
    return out;
  };

  // ---- tasks ----

  const taskLine = (t: HeroTask, extra: HTMLElement[]): HTMLElement => {
    const g = sim.state.persons.get(t.giver);
    const due = t.dueDay - sim.absDay;
    // is he fit for it (sim/hero/fit.ts)? Work of the hands asks for nothing but hands
    const f = t.what === 'work' || t.what === 'fetch' || t.what === 'deliver' ? null : hero!.fit(t.sc?.level ?? t.ms?.level ?? t.lootLevel);
    return h('div.mu-prow', null,
      h('span.mu-prow-ico', null, icon(TASK_ICON[t.what], 18)),
      h('div.mu-prow-main', null,
        h('div.mu-prow-name', null, h('b', null, t.title), ' ', chip(t.kind === 'great' ? 'great task' : t.kind, t.kind === 'great' ? 'vermilion' : t.kind === 'mission' ? 'lapis' : '')),
        h('div.mu-prow-sub', null, `${g ? `For ${g.first}` : ''}${t.need > 1 ? ` · ${t.what === 'fetch' ? '' : `${t.have} of ${t.need}`}` : ''} · ${formatMoney(t.pence)}${t.food ? ` + ${t.food} ${t.good ?? 'bread'}` : ''} · ${t.xp} experience${t.loot ? ` · ${t.loot === 'great-quest' ? 'a rich reward' : 'gear'}` : ''}`),
        f ? h('div.mu-prow-sub', { class: f.is === 'fit' ? 'mu-good' : f.is === 'beyond' ? 'mu-bad' : 'mu-warn' }, `Level ${t.sc?.level ?? t.ms?.level ?? t.lootLevel} · ${f.word}${f.is === 'beyond' && f.lacks.length ? ` · you want ${f.lacks.join(', ')}` : ''}`) : null,
        h('div.mu-prow-sub', null, t.state === 'active' ? (due < 0 ? 'Overdue' : due < 1 ? 'Due today' : `${Math.ceil(due)} days left`) : '')),
      ...extra);
  };

  const tasksTab = (v: HeroView): HTMLElement[] => {
    const out: HTMLElement[] = [];
    if (giver) {
      const g = sim.state.persons.get(giver);
      const offers = hero!.offers(giver);
      out.push(heading(g ? `${g.first} asks…` : 'Asked of you', 'scroll'));
      if (!offers.length) out.push(empty('Nothing more is asked of you today.', { icon: 'scroll' }));
      offers.forEach((t, i) => out.push(taskLine(t, [button('Take it', { size: 'small', icon: 'check', variant: 'primary', onClick: () => { say(hero!.accept(giver, i)); } })])));
    }
    out.push(heading(`In hand (${v.tasks.length})`, 'compass'));
    if (!v.tasks.length) out.push(empty('No tasks. Ask your lord for a mission (E on him), lend a hand to villagers at their work, or ask at an abbey.', { icon: 'compass' }));
    for (const t of v.tasks) out.push(taskLine(t, [button('Give up', { size: 'small', variant: 'ghost', onClick: () => say(hero!.abandon(t.id)) })]));
    out.push(heading('Scholars', 'book'));
    out.push(h('p.mu-small.mu-ink2', null, 'Philosophers and masters push knowledge forward. Your silver speeds your lord\'s scholars; without them it buys you lessons.'));
    out.push(h('div.mu-row.mu-gap-6', null, ...[24, 120, 480].map((d) => button(`Give ${formatMoney(d)}`, { size: 'small', icon: 'quill', disabled: v.money < d, onClick: () => say(hero!.donate(d)) }))));
    return out;
  };

  // ---- the bazaar (bazaar.ts) ----

  /** The smith makes it out of what you bring him (craft.ts). */
  const forgeList = (v: HeroView): HTMLElement[] => {
    if (!v.forge?.length) return [];
    return [heading('Made to order', 'anvil', h('span.mu-small.mu-dim', null, 'out of your own iron, leather, planks and cloth')),
      h('p.mu-small.mu-ink2', null, 'Cheaper than the stalls. Iron and leather are in dead men\'s bags, on wagons and in the markets; hides come off beasts; old gear can be taken apart for its stuff.'),
      ...v.forge.map((f) => itemLine(f.item, [
        chip(f.bill, f.lacks ? '' : 'green'),
        button(`Make it, ${formatMoney(f.fee)}`, { size: 'small', icon: 'hammer', disabled: !!f.lacks, tip: f.lacks ? `You need ${f.lacks}` : 'Into your pack', onClick: () => say(hero!.make(f.index)) }),
      ]))];
  };

  const bazaarTab = (v: HeroView): HTMLElement[] => {
    const bz = v.bazaar;
    if (!bz) return [empty('Nothing for sale here. Every town and city keeps a bazaar under its guildhall, and a village has its smith, who sells plain work.', { icon: 'coin' }), ...makersList(v)];
    const out: HTMLElement[] = [heading(bz.rack ? `The smith's rack at ${bz.name}` : `The bazaar of ${bz.name}`, 'coin', h('span.mu-small.mu-dim', null, `${bz.tier === 'city' ? 'A city market: the rarest pieces' : bz.tier === 'town' ? 'A town market' : bz.rack ? 'Village work' : 'A village market'} · new stock each week · you have ${formatMoney(v.money)}`))];
    if (bz.known) out.push(h('p.mu-small.mu-ink2', null, `${bz.known}. ${bz.tier === 'village' ? 'A village smith works to level 10; past that you must go to the towns.' : bz.tier === 'town' ? 'A town\'s smiths work to level 24; past that you must go to the cities.' : 'What it is known for its smiths also better for less.'}`));
    const books = bz.wares.filter((w) => w.kind === 'book');
    if (books.length) {
      out.push(heading('Books of arms', 'book', h('span.mu-small.mu-dim', null, `${bz.books} read · a skill point each`)));
      for (const b of books) out.push(h('div.mu-prow', null, h('span.mu-prow-ico', null, icon('book', 18)),
        h('div.mu-prow-main', null, h('div.mu-prow-name', null, h('b', null, b.name)), h('div.mu-prow-sub', null, b.sold ? 'Sold, or you have read all a scholar could teach you.' : 'Read it and gain a skill point to spend.')),
        button(b.sold ? 'Sold' : `Buy ${formatMoney(b.price)}`, { size: 'small', icon: 'coin', variant: 'primary', disabled: b.sold || v.money < b.price, onClick: () => say(hero!.buy(b.index)) })));
    }
    out.push(...forgeList(v));
    out.push(heading('Arms and armor', 'armour'));
    const items = bz.wares.filter((w) => w.kind === 'item' && w.item).sort((a, b) => (b.item!.score - a.item!.score));
    if (!items.length) out.push(empty('The stalls are bare this week.', { icon: 'bag' }));
    for (const w of items) {
      const it = w.item!;
      const worn = v.equip.find((e) => e.slot === it.slot)?.item;
      const better = worn ? it.score - worn.score : it.score;
      out.push(itemLine(it, [
        better > 0 && !it.cannot && !w.sold ? chip('better', 'green', 'arrow_up') : null,
        button(w.sold ? 'Sold' : `Buy ${formatMoney(w.price)}`, { size: 'small', icon: 'coin', disabled: w.sold || v.money < w.price, tip: it.cannot ? `${it.cannot}: you can buy it and grow into it` : 'Into your pack', onClick: () => say(hero!.buy(w.index)) }),
      ].filter((x): x is HTMLElement => !!x)));
    }
    out.push(...makersList(v));
    return out;
  };

  /** Where to go for what: the towns and cities, nearest first, and the thing each is known for (world/crafts.ts). */
  const makersList = (v: HeroView): HTMLElement[] => {
    if (!v.makers.length) return [];
    return [heading('Known for their work', 'anvil', h('span.mu-small.mu-dim', null, 'nearest first · each city is known for one thing')),
      ...v.makers.map((m) => h('div.mu-prow', null, h('span.mu-prow-ico', null, icon(m.city ? 'crown' : 'market', 18)),
        h('div.mu-prow-main', null,
          h('div.mu-prow-name', null, h('b', null, m.name), ' ', chip(m.craft, m.great ? 'gold' : m.city ? 'lapis' : '')),
          h('div.mu-prow-sub', null, `${m.city ? 'City' : 'Town'} · ${(m.dist / 1000).toFixed(1)} km off · level ${m.level}${m.level - v.level >= 5 ? ', well above you' : ''}${m.great ? ' · the best smiths of every kind' : ''}`))))];
  };

  // ---- the story (story.ts, script.ts) ----

  const storyTab = (v: HeroView): HTMLElement[] => {
    const st = v.story;
    if (!st) return [empty('This run was begun without the story. The open world, its missions and troubles are all still yours.', { icon: 'book' })];
    const out: HTMLElement[] = [];
    out.push(h('div', null, h('div.mu-story-act', null, st.actTitle), h('div.mu-small.mu-dim.mu-ital', null, st.actBlurb)));
    // a scene to read
    if (st.scene) {
      const sc = st.scene;
      const ack = sc.key.startsWith('ack:');
      out.push(h('div.mu-story-scene', null,
        h('h3', null, sc.title),
        ...sc.lines.map((l) => h(`p.mu-story-line${l.who ? '' : '.narrator'}`, null, l.who ? h('span.mu-story-who', null, `${l.who}: `) : null, l.text)),
        h('div.mu-story-choices', null,
          ...(ack ? [button('Continue', { size: 'small', icon: 'chev_right', variant: 'primary', onClick: () => { hero!.story.ack(); render(); } })]
            : sc.choices.map((c) => button(c.text, { size: 'small', icon: 'quill', onClick: () => say(hero!.story.choose(sc.key, c.id)) }))))));
    }
    if (st.done) out.push(h('div.mu-card', { style: { padding: '8px 12px' } }, h('b', null, `${st.title} is told.`), ' The world goes on: there are always more wars, and more wolves.'));
    if (st.chapter) {
      const c = st.chapter;
      out.push(heading(`Chapter ${c.index} of ${c.of}: ${c.title}`, 'book'), h('p.mu-small.mu-ink2', { style: { margin: '0 0 4px' } }, c.blurb));
      for (const o of st.objectives) out.push(h(`div.mu-story-obj.${o.state}`, null, icon(o.state === 'done' ? 'check' : o.state === 'now' ? 'chev_right' : 'dot', 16), h('span', null, o.text)));
      if (st.buttons.length) out.push(h('div.mu-row.mu-gap-6', { style: { margin: '6px 0' } },
        ...st.buttons.map((b) => button(b.label, { size: 'small', variant: 'primary', icon: b.id === 'found' ? 'flag' : b.id === 'own' ? 'crown' : 'swords', disabled: !b.enabled, tip: b.why,
          onClick: () => say(b.id === 'march' ? hero!.story.march() : b.id === 'found' ? hero!.story.found() : hero!.story.own()) }))));
      if (st.follow) out.push(h('p', null, button('Follow the main tale again', { size: 'small', icon: 'compass', onClick: () => { hero!.story.follow(null); render(); } })));
      out.push(h('p.mu-small.mu-dim.mu-ital', null, 'The gold marker leads to the next step. Whoever the tale needs you to speak to has a "Story" choice when you press E on them; if they are indoors, press E at their door.'));
    }
    // side quests
    const active = st.side.filter((q) => q.state === 'active');
    const open = st.side.filter((q) => q.state === 'open');
    const rest = st.side.filter((q) => q.state === 'later' || q.state === 'done');
    out.push(heading(`Side quests (${st.side.filter((q) => q.state === 'done').length} of ${st.side.length} done)`, 'scroll'));
    const line = (q: (typeof st.side)[number]): HTMLElement => h(`div.mu-prow.mu-story-side.${q.state}`, null,
      h('span.mu-prow-ico', null, icon(q.state === 'done' ? 'check' : q.state === 'active' ? 'compass' : q.state === 'open' ? 'exclaim' : 'lock', 18)),
      h('div.mu-prow-main', null,
        h('div.mu-prow-name', null, h('b', null, q.title), q.state === 'open' ? chip('to hear', 'gold') : null,
          q.state === 'active' ? (st.follow === q.id ? chip('followed', 'gold') : button('Follow', { size: 'small', icon: 'compass', tip: 'Put the gold marker on this one', onClick: () => { hero!.story.follow(q.id); render(); } })) : null),
        h('div.mu-prow-sub', null, q.now ? `Now: ${q.now}` : q.state === 'open' ? `${q.blurb} Ask ${q.giver ?? 'around'} (E on them).` : q.gate ?? q.blurb),
        h('div.mu-small.mu-dim.mu-ital', null, q.source)));
    for (const q of [...active, ...open, ...rest]) out.push(line(q));
    // the road so far
    out.push(heading('The tale', 'crown'), h('div.mu-story-chapters', null, ...st.chapters.filter((c) => c.title).map((c) => h(`span.mu-story-ch.${c.state}`, { tip: `Act ${c.act}` }, c.title)),
      h('span.mu-small.mu-dim', null, `${st.chapters.filter((c) => c.state === 'later').length} more to come`)));
    if (st.log.length) {
      out.push(heading('Chronicle', 'quill'));
      for (const l of st.log) out.push(h('div.mu-small', null, h('span.mu-dim', null, `Day ${l.day}. `), l.text));
    }
    return out;
  };

  // ---- war and lands (campaign.ts) ----

  const warTab = (v: HeroView): HTMLElement[] => {
    const w = v.war;
    const out: HTMLElement[] = [];
    const toOwn = Math.max(0, w.ownFrom - w.conquests), alone = !!v.liege && v.liege.id === sim.state.run.playerId;
    const open = hero!.command.open();
    out.push(h('div.mu-row', { style: { gap: '10px', marginBottom: '6px' } },
      button('The war map', { variant: 'primary', icon: 'swords', disabled: !open, onClick: () => { ctx.close(); ctx.open({ panel: 'ext', name: 'warmap' }); } }),
      h('span.mu-small.mu-ink2', null, open ? `Call out hosts and send them (${keyLabel('KeyC')}).` : hero!.command.view()?.why ?? '')));
    out.push(heading('Conquests', 'castle'), h('div.mu-card', { style: { padding: '8px 12px' } },
      h('div', null, h('b', null, `${w.conquests} place${w.conquests === 1 ? '' : 's'} taken`), alone ? '.' : ` with your lord's host.`),
      h('div.mu-small.mu-ink2', null, alone ? 'You serve nobody. Every place your host takes is yours, and its men with it.' : toOwn > 1
        ? `Help take ${toOwn - 1} more place${toOwn - 1 === 1 ? '' : 's'}, and the ${w.ownFrom === 3 ? 'third' : `${w.ownFrom}th`} one taken is given to you to hold: its rents and its men are yours. The first ones he sends you against are villages.`
        : toOwn === 1 ? 'The next place you help take is given to you to hold: its rents and its men are yours.'
          : 'Every place you help take from now on is given to you to hold.'),
      h('div.mu-small.mu-dim', null, `${alone ? 'Your' : 'Your lord\'s'} garrison at ${v.home || 'his seat'}: ${w.garrison} ${w.garrison === 1 ? 'man' : 'men'}. The lads of the place drill and join it every few days.`)));
    out.push(heading(`Your places (${w.held.length})`, 'crown'));
    if (!w.held.length) out.push(empty('Nothing of your own yet.', { icon: 'crown' }));
    for (const p of w.held) out.push(h('div.mu-prow', null, h('span.mu-prow-ico', null, icon('home', 18)),
      h('div.mu-prow-main', null, h('div.mu-prow-name', null, h('b', null, p.name)), h('div.mu-prow-sub', null, `${p.people} people · about ${formatMoney(Math.round(p.people * 0.025 * 7 * 100) / 100)} a week in rents`))));
    // the wars of others (sim/hero/tide.ts)
    if (w.tide.foes.length) {
      out.push(heading('Who is after you', 'swords'));
      for (const f of w.tide.foes) out.push(h('div.mu-prow', null, h('span.mu-prow-ico', null, icon('swords', 18)),
        h('div.mu-prow-main', null, h('div.mu-prow-name', null, h('b', null, f.by)), h('div.mu-prow-sub', null, f.nemesis ? `The lord you left, at ${f.place}. His riders look for you for as long as he lives.` : `Holds ${f.place}. His men look for you on the roads for ${f.days} day${f.days === 1 ? '' : 's'} more, or until you have a treaty there.`))));
    }
    if (w.tide.word.length) {
      out.push(heading('Letters and word of the wars', 'scroll'));
      for (const q of w.tide.word.slice(0, 6)) out.push(h('p.mu-small', null, h('span.mu-dim', null, `${sinceWord(sim.absDay - q.day)}: `), q.text));
    }
    // the treaties (sim/hero/treaties.ts)
    out.push(heading(`Your treaties (${w.treaties.length})`, 'scroll'));
    if (!w.treaties.length) out.push(empty('None yet. At the hall of a place that is not your lord\'s (E at its door) you can ask for safe conduct, then a share of its tolls, then sworn aid. Each pays you by the week, and pays for men.', { icon: 'scroll' }));
    for (const t of w.treaties) out.push(h('div.mu-prow', null, h('span.mu-prow-ico', null, icon('scroll', 18)),
      h('div.mu-prow-main', null, h('div.mu-prow-name', null, h('b', null, t.name), ' ', chip(t.word, t.kind === 'aid' ? 'gold' : t.kind === 'trade' ? 'lapis' : '')),
        h('div.mu-prow-sub', null, t.stopped ? 'Stopped: your lords are at war' : `${formatMoney(Math.round(t.pays * 7))} a week · ${formatMoney(Math.round(t.paid))} so far`))));
    if (w.rentTotal > 0) out.push(h('div.mu-small.mu-dim', null, `Rents so far: ${formatMoney(Math.round(w.rentTotal))}.`));
    out.push(heading(alone ? 'Send out your host' : 'Counsel your lord', 'flag'));
    out.push(h('p.mu-small.mu-ink2', null, alone ? 'You name the place, your towns send their men, and you ride at the head of them.' : `A man who has served well is heard. Urging a war costs ${8} renown (you need ${w.urgeCost}; you have ${v.renown}). The host marches at once and you ride with it.`));
    if (w.urgeWhy) out.push(h('p.mu-small.mu-dim.mu-ital', null, w.urgeWhy));
    if (!w.targets.length) out.push(empty(alone ? 'No place that is not yours within a week\'s ride.' : 'No place outside your lord\'s realm within a week\'s ride.', { icon: 'flag' }));
    for (const t of w.targets) out.push(h('div.mu-prow', null, h('span.mu-prow-ico', null, icon(t.kind === 'city' || t.kind === 'castle' ? 'castle' : 'home', 18)),
      h('div.mu-prow-main', null, h('div.mu-prow-name', null, h('b', null, t.name), ' ', chip(t.kind, t.kind === 'village' || t.kind === 'hamlet' ? '' : 'vermilion')),
        h('div.mu-prow-sub', null, `${(t.dist / 1000).toFixed(1)} km from his seat · danger level ${t.level}`)),
      button(alone ? 'March' : 'Urge an attack', { size: 'small', icon: 'swords', variant: 'primary', disabled: !!w.urgeWhy, tip: w.urgeWhy ?? `March on ${t.name}`, onClick: () => say(hero!.urge(t.sid)) })));
    out.push(heading(alone ? 'Your host' : 'Your lord\'s host', 'castle'));
    out.push(h('p.mu-small.mu-ink2', null, 'A besieging host lives on what it carries: the town starves, and so can you. Send a cart of bread and salt meat to keep it before the walls.'));
    out.push(h('div.mu-row.mu-gap-6', null,
      ...[60, 240, 960].map((d) => button(`Send ${formatMoney(d)}`, { size: 'small', icon: 'box', disabled: v.money < d, onClick: () => say(hero!.resupply(d)) }))));
    return out;
  };

  // his men, one by one (sim/hero/companions.ts), the companies in his pay (company.ts), and who drinks at this tavern
  let sendTo = -1;
  const menTab = (v: HeroView): HTMLElement[] => {
    const m = hero!.men(), out: HTMLElement[] = [];
    const row = (ico: Parameters<typeof icon>[0], name: string, chipText: string, sub: string, ...buttons: Array<HTMLElement | null>): HTMLElement =>
      h('div.mu-prow', null, h('span.mu-prow-ico', null, icon(ico, 18)),
        h('div.mu-prow-main', null, h('div.mu-prow-name', null, h('b', null, name), ' ', chip(chipText)), h('div.mu-prow-sub', null, sub)), ...buttons.filter((b): b is HTMLElement => !!b));
    if (m.tavern) {
      const t = m.tavern;
      out.push(heading(`${t.lord} men at the tavern of ${t.place}`, 'coin'));
      for (const o of t.offers) out.push(row(o.kind === 'archer' ? 'hunting' : 'swords', o.label[0].toUpperCase() + o.label.slice(1), `level ${o.level}`, o.whyWeek ?? 'For a week, then he goes home; or yours for good, and no more to pay',
        button(`A week · ${formatMoney(o.week)}`, { size: 'small', disabled: !!o.whyWeek, tip: o.whyWeek ?? 'Seven days in his lord\'s coat', onClick: () => say(hero!.hireMan(o.kind, false)) }),
        button(`For good · ${formatMoney(o.good)}`, { size: 'small', variant: 'primary', disabled: !!o.whyGood, tip: o.whyGood ?? 'He leaves his lord for you', onClick: () => say(hero!.hireMan(o.kind, true)) })));
      for (const c of hero!.companies()) out.push(row('flag', c.name[0].toUpperCase() + c.name.slice(1), `${c.size} men`, c.why ?? `${c.about} · ${c.days} days; they wait, and come when you sound your horn`,
        button(formatMoney(c.price), { size: 'small', disabled: !!c.why, tip: c.why ?? 'Hire the whole company', onClick: () => say(hero!.engage(c.index)) })));
      if (v.war.company) out.push(button(`Keep ${v.war.company.name} longer`, { size: 'small', onClick: () => say(hero!.engage(-1)) }));
    }
    out.push(heading(`Your men (${m.men.length} of ${m.cap})`, 'users'));
    out.push(h('p.mu-small.mu-ink2', null, 'Hired men get better when you pay for their drill, one level a day. True companions cannot be bought: at most four ever come, for the deeds you do, and they rise as you rise.'));
    if (!m.men.length && !v.war.company) out.push(empty('Nobody yet. In a tavern or an alehouse the lord\'s men can be hired for a week, or for good.', { icon: 'users' }));
    if (m.men.length > 1) {
      const some = (st: string): boolean => m.men.some((x) => x.state === st && (st === 'with' || x.near));
      out.push(h('div.mu-row.mu-gap-6', null,
        button('All stay here', { size: 'small', disabled: !some('with'), onClick: () => say(hero!.order('all', 'stay')) }),
        button('All follow me', { size: 'small', disabled: !some('stay'), onClick: () => say(hero!.order('all', 'follow')) })));
    }
    for (const x of [...m.men].sort((a, b) => Number(b.friend) - Number(a.friend))) out.push(row(x.friend ? 'crown' : x.kind === 'archer' ? 'hunting' : 'swords', x.name, `${x.friend ? 'companion, ' : ''}${x.kind}, level ${x.level}`, `${x.where[0].toUpperCase()}${x.where.slice(1)} · ${x.terms}${x.hurt > 10 ? ` · hurt (${x.hurt}%)` : ''}`,
      x.state === 'with' ? button('Stay here', { size: 'small', onClick: () => say(hero!.order(x.id, 'stay')) })
        : x.state === 'stay' && x.near ? button('Follow me', { size: 'small', variant: 'primary', onClick: () => say(hero!.order(x.id, 'follow')) })
          : x.call ? button(`Call him here · ${formatMoney(x.call)}`, { size: 'small', icon: 'scroll', disabled: v.money < x.call, tip: 'A pigeon, and his food and drink for the way', onClick: () => say(hero!.pigeon(x.id, 'here')) }) : null,
      x.friend ? null : button(`Drill · ${formatMoney(x.drill)}`, { size: 'small', disabled: !!x.whyDrill, tip: x.whyDrill ?? 'A day with an old sergeant: he goes up a level', onClick: () => say(hero!.drill(x.id)) }),
      button('Let go', { size: 'small', variant: 'ghost', tip: 'He goes his way', onClick: () => say(hero!.order(x.id, 'part')) })));
    if (m.calls.length) {
      if (!m.calls.some((c) => c.dest === sendTo)) sendTo = m.calls[0].dest;
      const c = m.calls.find((q) => q.dest === sendTo)!;
      const sel = h('select.mu-input', { 'aria-label': 'Where they are to meet you' }, ...m.calls.map((q) => h('option', { value: String(q.dest), selected: q.dest === sendTo }, q.name))) as HTMLSelectElement;
      sel.addEventListener('change', () => { sendTo = Number(sel.value); render(); });
      out.push(heading('Send a pigeon', 'scroll'));
      out.push(h('p.mu-small.mu-ink2', null, 'A bird finds the men you left elsewhere and tells them where to meet you. Birds go up from a dovecote or a tavern, or out of your own cage (Letters).'));
      out.push(h('div.mu-row.mu-gap-6', null, h('span.mu-small', null, 'All of them to'), sel,
        button(`Send · ${formatMoney(c.cost)}`, { size: 'small', variant: 'primary', disabled: v.money < c.cost, onClick: () => say(hero!.pigeon('all', c.dest < 0 ? 'here' : c.dest)) })));
    }
    if (m.wage) out.push(h('p.mu-small.mu-dim', null, `Those who serve for a wage want ${formatMoney(m.wage)} at the end of each week.`));
    const w = v.war;
    if (w.company) out.push(row('flag', w.company.name, `${w.company.men} men`, `${w.company.days} day${w.company.days === 1 ? '' : 's'} more · ${w.company.out ? 'at your side' : `waiting at ${w.company.place}`}`,
      w.company.out ? button('Send them off', { size: 'small', onClick: () => say(hero!.standDown()) }) : null));
    if (w.canCall) out.push(button('Sound your horn', { size: 'small', icon: 'flag', variant: 'primary', tip: 'Those who wait come to you at a run', onClick: () => say(hero!.horn()) }));
    return out;
  };

  // the birds (sim/hero/post.ts): what they brought, what he can send with one, and the cage
  const fresh = new Set<number>();
  const lettersTab = (v: HeroView): HTMLElement[] => {
    for (const l of hero!.post.view().letters) if (!l.read) fresh.add(l.id);
    hero!.post.read();
    const p = hero!.post.view(), out: HTMLElement[] = [], alone = v.liege?.id === sim.state.run.playerId;
    const row = (ico: Parameters<typeof icon>[0], name: string, sub: string, b: HTMLElement | null): HTMLElement =>
      h('div.mu-prow', null, h('span.mu-prow-ico', null, icon(ico, 18)), h('div.mu-prow-main', null, h('div.mu-prow-name', null, h('b', null, name)), h('div.mu-prow-sub', null, sub)), b);
    const send = (label: string, run: () => { ok: boolean; reason?: string; message?: string }, off?: string | null): HTMLElement => button(label, { size: 'small', variant: 'primary', disabled: !!(p.why ?? off), tip: p.why ?? off ?? undefined, onClick: () => say(run()) });
    out.push(heading('Send a bird', 'scroll'));
    out.push(row('box', `Your cage: ${p.cage} bird${p.cage === 1 ? '' : 's'}`, p.house ? `You stand at the birds of ${p.house}: send as many as you like, and take some with you.` : 'From here one goes out of the cage. At a dovecote or a tavern they are to be had.',
      p.house ? button('Take one · 8 coins', { size: 'small', disabled: p.cage >= 3 || v.money < 1, onClick: () => say(hero!.post.buy()) }) : null));
    if (p.raid && !p.raid.ready) out.push(row('castle', `To ${p.raid.home}`, `Men of ${p.raid.foe} are coming${p.raid.in > 0 ? `, in about ${Math.max(1, Math.round(p.raid.in * 24))} hours` : ''}. Tell them to bar the gate.`, send('Warn them', () => hero!.post.write('ready'))));
    for (const q of p.prices) out.push(row('coin', `To the reeve of ${q.name}`, `${formatMoney(q.pence)} on your head, for ${q.days} day${q.days === 1 ? '' : 's'} more. Pay it, and nobody comes for you.`, send(`Pay ${formatMoney(q.pence)}`, () => hero!.post.write('pay', q.sid), v.money < q.pence ? 'Your purse is too light.' : null)));
    if (v.war.retinue > 0) out.push(row('users', 'To your men', 'Tell those you left elsewhere where to meet you.', button('Who, and where', { size: 'small', onClick: () => { tab = 'men'; render(); } })));
    if (v.liege || alone) out.push(row('crown', alone ? 'To your reeve' : `To ${v.liege!.name}`, 'Ask what there is to know: wars, hosts, and how it goes at home.', send('Ask for news', () => hero!.post.write('news'))));
    out.push(heading('What the birds brought', 'quill'));
    if (!p.letters.length) out.push(empty('Nothing yet.', { icon: 'scroll' }));
    for (const l of p.letters) out.push(h('div.mu-card', { style: { padding: '7px 11px', margin: '4px 0' } },
      h('div.mu-small.mu-dim', null, `From ${l.from} · ${sinceWord(sim.absDay - l.day)}`, fresh.has(l.id) ? ' ' : null, fresh.has(l.id) ? chip('new', 'gold') : null), ...l.text.split('\n\n').map((t) => h('p', { style: { margin: '3px 0 6px' } }, t))));
    return out;
  };

  // owner's pass: only the pages that have something on them; upgrades stand under the skills, the war and the market when there is one
  const first = hero?.view();
  const showWar = !!first && (tab === 'war' || !!hero?.command.open() || first.war.conquests > 0 || first.war.held.length > 0 || first.war.tide.word.length > 0 || !!first.story?.buttons.length);
  const showMen = !!first && (tab === 'men' || first.war.retinue > 0 || !!first.war.company);
  const tabBar = tabs([
    { id: 'story', label: 'Story', icon: 'book', tip: 'The tale: chapters, side quests, the chronicle' },
    { id: 'hero', label: 'Hero', icon: 'user', tip: 'Level, stats, your lord' },
    { id: 'gear', label: 'Gear and bag', icon: 'bag', tip: 'What you wear, your pack, and the goods you carry' },
    ...(first?.horse?.name || first?.horse?.shop || tab === 'horse' ? [{ id: 'horse', label: 'Horse', icon: 'horse' as const, tip: 'Your horse, what she wears, and what a stable sells' }] : []),
    { id: 'skills', label: 'Skills', icon: 'sparkle', tip: 'The class tree, and what money can teach you' },
    { id: 'tasks', label: 'Tasks', icon: 'scroll', tip: 'Missions, jobs, abbey tasks' },
    ...(showMen ? [{ id: 'men', label: 'Men', icon: 'users' as const, tip: 'Who follows you, who stays where, and a pigeon to call them' }] : []),
    { id: 'letters', label: hero?.post.view().unread ? `Letters (${hero.post.view().unread})` : 'Letters', icon: 'scroll' as const, tip: 'What the birds brought, and what you can send with one' },
    ...(showWar ? [{ id: 'war', label: 'War', icon: 'castle' as const, tip: 'Conquests, your places, your treaties' }] : []),
    ...(first?.bazaar || tab === 'bazaar' ? [{ id: 'bazaar', label: first?.bazaar?.rack ? 'The smith' : 'Bazaar', icon: 'coin' as const, tip: 'What is for sale over this counter' }] : []),
  ], tab, (id) => { tab = id as HeroTab; note.textContent = ''; if (id !== 'tasks') giver = 0; render(); });

  function render(): void {
    const v = hero?.view();
    if (!v) { content.replaceChildren(empty('This run has no hero. Start a new run and choose "Live as a hero".', { icon: 'swords' })); head.replaceChildren(); return; }
    head.replaceChildren(...headRow(v));
    tabBar.set(tab === 'upgrades' ? 'skills' : tab);
    tabBar.badge('skills', v.points || null);
    tabBar.badge('story', v.story?.scene ? '!' : null);
    const rows = tab === 'story' ? storyTab(v) : tab === 'hero' ? heroTab(v) : tab === 'gear' ? gearTab(v) : tab === 'horse' ? horseTab(v) : tab === 'skills' || tab === 'upgrades' ? [...skillsTab(v), ...upgradesTab(v)] : tab === 'men' ? menTab(v) : tab === 'letters' ? lettersTab(v) : tab === 'war' ? warTab(v) : tab === 'bazaar' ? bazaarTab(v) : tasksTab(v);
    const keep = content.scrollTop;
    content.replaceChildren(...rows);
    content.scrollTop = keep;
    if (tab === 'gear') drawDoll();
  }

  win.body.classList.add('mu-hero-page'); // only the page itself scrolls, under its head and tabs
  win.body.append(head, tabBar.el, content, note);
  render();
  let sig = '';
  ctx.interval(500, () => {
    const s = `${hero?.version() ?? 0}|${Math.floor(sim.absDay * 24)}`;
    if (s !== sig) { sig = s; render(); } else if (tab === 'gear') goods?.render();
  });
  return panelOf({ id: HERO_PANEL, pauses: 'menu', backdropCloses: ctx }, win.el, {
    dispose: () => { dollRo?.disconnect(); if (dollRaf) cancelAnimationFrame(dollRaf); },
  });
}

registerPanel(HERO_PANEL, (ctx, req) => heroPanel(ctx, req));
