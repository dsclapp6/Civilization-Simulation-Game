// "You are born …": the reveal shown at the start of a run. Who you are, where, to whom, with what
// stats, what life holds for your class, and what your points are multiplied by. A run that starts as a lord
// (a grown holder of a manor) gets "You are the lord of …": his lands and what ruling them means.
import { STAT_CAP } from '../../core/domain';
import { keyLabel } from '../core/controls';
import { h } from '../core/dom';
import { dateText, trim } from '../core/format';
import { icon } from '../core/icons';
import { STAT_ICON } from '../core/iconMap';
import { birthModel, type BirthModel, type KinLine } from '../core/models';
import { STAT_INFO } from '../core/text';
import { button, chip, heading, statBar } from '../components/widgets';
import { createWindow } from '../components/window';
import type { PanelCtx, UiPanel } from '../app/panel';
import { panelOf } from './base';

function kinRow(k: KinLine): HTMLElement {
  return h('li.mu-kin-row', { class: k.alive ? '' : 'dead' },
    h('span.mu-kin-name', null, k.name),
    h('span.mu-dim.mu-small', null, `${k.relation}${k.alive ? '' : ' (deceased)'}`),
    h('span.mu-kin-age.mu-num', null, `${k.age}`),
    h('span.mu-dim.mu-small.mu-trunc', null, k.occupation));
}

export function birthPanel(ctx: PanelCtx): UiPanel {
  const m: BirthModel | null = birthModel(ctx.sim);
  // a lord (the run began as one): a grown holder of titles, not a child of the village
  const held = m ? [...ctx.sim.state.titlesHeldBy(m.id)].sort((a, b) => b.kind.localeCompare(a.kind)) : [];
  // hero pass (docs/HERO.md): one hero of a class, a grown soldier in a lord's service
  const heroRun = ctx.sim.state.run.hero;
  const hv = heroRun ? (ctx.sim.services.hero?.view() ?? null) : null;
  const lord = !heroRun && !!m && m.age >= 18 && held.length > 0;
  const win = createWindow({ title: heroRun ? 'You take up arms…' : lord ? 'You are the lord…' : 'You are born…', subtitle: m ? dateText(ctx.sim.absDay) : '', icon: 'crown', size: 'xl' });
  if (!m) {
    win.body.append(h('p.mu-empty', null, 'No one is born yet.'));
    win.showFoot(h('div.mu-grow'), button('Close', { onClick: () => ctx.close() }));
    return panelOf({ id: 'birth', group: 'screen', pauses: 'always', escape: 'close', mode: 'screen', hidesHud: true }, win.el);
  }

  const stats = h('div.mu-birth-stats', null, m.stats.map((s) =>
    h('div.mu-birth-stat', { tip: `${STAT_INFO[s.id].affects}\nPotential ${s.potential}${s.ranks ? ` (including ${s.ranks} bought rank${s.ranks > 1 ? 's' : ''})` : ''}; the cap is ${STAT_CAP}.` },
      h('span.mu-birth-stat-ico', null, icon(STAT_ICON[s.id], 18)),
      h('span.mu-birth-stat-name', null, STAT_INFO[s.id].name),
      statBar(s.value, s.potential),
      h('span.mu-birth-stat-val.mu-num', null, h('b', null, trim(s.value, 1)), h('span.mu-dim', null, ` / ${s.potential}`)),
      s.ranks > 0 ? chip(`+${s.ranks}`, 'gold', 'coin', 'Ranks bought with Legacy gold') : h('span')),
  ));

  const family = h('div.mu-col.mu-gap-6', null,
    m.parents.length ? h('ul.mu-kin', null, m.parents.map(kinRow)) : h('p.mu-dim.mu-small.mu-ital', null, 'Your parents are long dead or unknown.'),
    m.siblings.length ? h('ul.mu-kin', null, m.siblings.slice(0, 5).map(kinRow)) : h('p.mu-dim.mu-small.mu-ital', null, 'You have no brothers or sisters.'),
    m.siblings.length > 5 ? h('div.mu-dim.mu-small', null, `…and ${m.siblings.length - 5} more`) : null,
  );

  const left = h('div.mu-birth-left', null,
    h('div.mu-reveal', { style: { '--i': 0 } }, h('div.mu-birth-name', null, m.name),
      h('div.mu-birth-headline', null, heroRun
        ? `A ${m.age}-year-old ${hv?.className.toLowerCase() ?? heroRun.cls}${hv?.liege ? `, sworn to ${hv.liege.name}` : ''}${hv?.home && !hv.liege?.name.endsWith(` of ${hv.home}`) ? ` of ${hv.home}` : ''}`
        : lord
        ? `A ${m.age}-year-old ${m.sex === 'm' ? 'man' : 'woman'}, ${m.sex === 'm' ? 'lord' : 'lady'} of ${held.map((t) => t.name).join(' and ')}`
        : `${m.age === 12 ? 'A twelve-year-old' : `A ${m.age}-year-old`} ${m.sex === 'm' ? 'boy' : 'girl'}, ${m.headline}`)),
    h('div.mu-row.mu-wrap.mu-gap-6.mu-reveal', { style: { '--i': 1 } },
      chip(m.rank.name, 'gold', 'shield'), chip(`Aged ${m.age}`, '', 'calendar'), m.rank.career !== 'Child' ? chip(m.rank.career, '', 'hammer') : null,
      chip(m.settlement.kind, '', 'pin'), m.settlement.lord ? chip(`Lord: ${m.settlement.lord}`, '', 'crown') : null),
    h('p.mu-prose.mu-dropcap.mu-birth-life.mu-reveal', { style: { '--i': 2 } }, heroRun
      ? `You serve your lord with ${heroRun.cls === 'knight' ? 'sword and shield' : heroRun.cls === 'archer' ? 'the bow, and a knife when they close' : 'knives and the dark'}. ${heroRun.story === false ? '' : 'Your tale, From Spear to Crown, begins at his muster. '}Ask him for a mission (E on him), lend a hand to villagers for coin and bread, ask at the abbeys for their tasks. Beat outlaws for their gear, find the chests on the summits and the relics under guard. Ask leave before you leave his lands, or you will be named a deserter. ${keyLabel('KeyU')} opens the Hero page: ${heroRun.story === false ? '' : 'the story, '}your gear, skill tree and upgrades. ${keyLabel('KeyG')} draws your weapon, ${keyLabel('KeyQ')} and ${keyLabel('KeyV')} use your class skills in a fight, and ${keyLabel('Tab')} brings up your weapons, bandages and food.`
      : lord
      ? `The manor is yours: its fields, its purse and its men. Ruling means choosing what the fields will grow, how much of your people's week-work goes to building, what your scholars work out, whom you raise to arms and what your steward buys and sells. All of it is done from the seat of government (U), and the world goes on while you walk your lands as a man of flesh: you can drill, fight, trade and talk like anyone, and take up another life (V) whenever you wish.`
      : m.life),
    h('div.mu-birth-mult.mu-reveal', { style: { '--i': 3 } },
      h('div.mu-birth-mult-big', null, icon('star_f', 18), `Points ×${trim(m.multiplier.total, 2)}`),
      h('div.mu-small.mu-ink2', null,
        `${m.className} birth ×${trim(m.multiplier.birth, 2)} · ${m.multiplier.difficultyName[0].toUpperCase()}${m.multiplier.difficultyName.slice(1)} ×${trim(m.multiplier.difficulty, 2)}. `,
        'Harder births earn more; every point becomes Legacy gold, one for each ten.')),
  );

  const right = h('div.mu-birth-right', null,
    h('div.mu-reveal', { style: { '--i': 1 } }, heading('Your nature', 'sparkle', m.ranksBought ? chip(`${m.ranksBought} ranks bought`, 'gold') : null), stats,
      h('div.mu-tiny.mu-dim', null, `Bars show your strength now and, pale, the potential it can grow toward (cap ${STAT_CAP}).`)),
    h('div.mu-reveal', { style: { '--i': 2 } }, heading('Your family', 'users'), family),
    h('div.mu-reveal', { style: { '--i': 3 } }, heading('Your household', 'home'),
      h('p.mu-small', null,
        `${m.household.size} ${m.household.size === 1 ? 'soul lives' : 'souls live'} under one roof, in ${m.household.home}`,
        m.household.headName ? `, headed by ${m.household.headRelation === 'yourself' ? 'you' : m.household.headRelation ? `your ${m.household.headRelation}, ${m.household.headName}` : m.household.headName}` : '', '. ',
        `${m.settlement.name} is a ${m.settlement.kind} of about ${m.settlement.population} people${m.settlement.county ? `, in ${m.settlement.county}` : ''}.`)),
  );

  win.body.append(h('div.mu-birth', null, left, right));
  win.showFoot(
    h('span.mu-dim.mu-small.mu-ital', null, heroRun ? 'Level 1 of 40: everything you are still to win.' : lord ? 'You begin as the master of your own lands; the seat of government opens first.' : 'You begin at twelve, with your family, your hands and your name.'),
    h('div.mu-grow'),
    button(heroRun ? 'Ride out' : lord ? 'Take your seat' : 'Begin your life', { variant: 'primary', size: 'big', icon: 'play', onClick: () => ctx.close() }),
  );
  return panelOf({ id: 'birth', group: 'screen', pauses: 'always', escape: 'ignore', mode: 'screen', hidesHud: true }, win.el, {
    key: (intent) => { if (intent.type === 'enter') { ctx.close(); return true; } return false; },
  });
}
