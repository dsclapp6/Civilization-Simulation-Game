// The drawer of the map (panels/atlas.ts): the places of the land to search and read about, travel by the road, the people of a place,
// and the layers of the map (lands, outposts, deposits). It starts shut; the tab at the map's left edge opens and shuts it (owner's
// pass, Dec 2026: before, this was a map of its own with a window that could not be put away).
import type { SettlementKind } from '../../core/domain';
import { settlementCard } from '../../sim/api';
import { h, replace } from '../core/dom';
import { distanceText, plural, thousands } from '../core/format';
import { icon, type IconName } from '../core/icons';
import { SETTLEMENT_ICON } from '../core/iconMap';
import {
  DEPOSIT_COLOR, DEPOSIT_KINDS, DEPOSIT_NAME, KIND_FILTERS, ROLE_GROUPS, buildRows, cssColor, defaultLayers, depositShown, depositTip, distanceFrom, groupCounts, houseColor, kindWord,
  marketDayText, peopleOfSettlement, prosperityWords, richnessWords, searchPeople, searchRows, whoseLands, type DepositKind, type KindFilter, type MapLayers, type PeopleRow,
  type PlaceRow, type RoleGroup,
} from '../core/mapModel';
import { travelView } from '../core/hudModel';
import { bar, button, chip, empty } from '../components/widgets';
import type { PanelCtx } from '../app/panel';
import { isHeroRun } from '../core/modules';
import { ruleOffer } from '../ruler/ruleTown';
import '../builder/lands.css';
import { every } from './base';

const HEX = (c: number): string => `#${(c & 0xffffff).toString(16).padStart(6, '0')}`;

/** Which layers of the map are on, and whether the drawer is out: kept while the game runs, so a reopened map looks as it was left. */
let layerState: MapLayers = { ...defaultLayers(), borders: false, outposts: false, deposits: false };
let drawerOut = false;

export const DEPOSIT_ICON: Record<DepositKind, IconName> = { iron: 'mining', stone: 'masonry', clay: 'cup', salt: 'drop', silver: 'sparkle', gold: 'star_f' };
/** The working a deposit is dug with. */
const DEPOSIT_WORKS: Record<DepositKind, string> = { iron: 'mine', silver: 'mine', gold: 'mine', stone: 'quarry', clay: 'clay_pit', salt: 'salt_pan' };

export interface MapDrawerPort {
  /** Bring this spot to the middle of the map. */
  focus(x: number, z: number): void;
  /** Something the map draws has changed (the layers, the place chosen). */
  redraw(): void;
  /** The drawer was pulled out or pushed in. */
  opened(on: boolean): void;
  /** Set the marker on a place. */
  mark(x: number, z: number, label: string): void;
}

export interface MapDrawer {
  readonly el: HTMLElement;
  readonly layers: () => MapLayers;
  /** The place and the deposit chosen (−1: none). */
  selected(): number;
  deposit(): number;
  isOpen(): boolean;
  toggle(on?: boolean): void;
  select(id: number, focus?: boolean): void;
  selectDeposit(id: number): void;
  travel(id: number): void;
  /** The colour of the lands of a place (the House that holds them). */
  colourOf(id: number): number;
  tick(now: number): void;
}

export function mapDrawer(ctx: PanelCtx, port: MapDrawerPort): MapDrawer {
  const sim = ctx.sim;
  const world = sim.world;
  const terr = ctx.game.territory;
  const cons = ctx.game.construction;
  const hero = isHeroRun(sim);

  let query = '';
  let filter: KindFilter = 'all';
  let selected = -1;
  let selectedDeposit = -1;
  let view: 'places' | 'people' = 'places';
  let message = '';

  const me = sim.state.persons.get(ctx.playerId());
  const here = me?.settlement ?? -1;
  const from = (): { x: number; z: number } => {
    const b = ctx.player.body();
    if (b) return b;
    const s = world.settlements.find((x) => x.id === here);
    return s ? { x: s.x, z: s.z } : { x: 0, z: 0 };
  };
  const kingdomOf = (id: number): { name: string; color: number } => {
    const k = world.kingdoms.find((x) => x.id === id);
    return { name: k?.name ?? '', color: k?.color ?? 0x888888 };
  };

  const rows = (): PlaceRow[] => buildRows(world.settlements, from(), here, kingdomOf);

  const search = h<HTMLInputElement>('input.mu-input.mu-map-search', { type: 'search', placeholder: 'Search places…', 'aria-label': 'Search places' });
  search.addEventListener('input', () => { query = search.value; renderList(); });
  const filters = h('div.mu-row.mu-wrap.mu-gap-4');
  const layerRow = h('div.mu-row.mu-wrap.mu-gap-4.mu-map-layers');
  const list = h('div.mu-map-list.mu-scroll');
  const detail = h('div.mu-map-detail');
  const topEl = h('div.mu-map-top', null, search, filters, layerRow);
  const peopleEl = h('div.mu-map-people.mu-hide');
  const body = h('div.mu-mapdrawer-body', null, topEl, list, peopleEl, detail);
  const tab = h<HTMLButtonElement>('button.mu-mapdrawer-tab', { type: 'button', tip: 'The places of the land: search, read about them, travel by the road' });
  const el = h('div.mu-mapdrawer', null, body, tab);
  tab.addEventListener('click', () => toggle());

  function toggle(on = !drawerOut): void {
    drawerOut = on;
    el.classList.toggle('out', on);
    tab.setAttribute('aria-expanded', String(on));
    replace(tab, icon(on ? 'chev_left' : 'chev_right', 14), h('span', null, 'Places'));
    if (on) applyView();
    port.opened(on);
  }

  const renderFilters = (): void => {
    replace(filters, KIND_FILTERS.map((f) => {
      const b = h<HTMLButtonElement>('button.mu-chip.mu-click', { type: 'button', class: f.id === filter ? 'lapis' : '' }, f.label);
      b.addEventListener('click', () => { filter = f.id; renderFilters(); renderList(); });
      return b;
    }));
  };

  // ---- the layers: borders, outposts, deposits by kind
  const touchLayers = (): void => { renderLayers(); port.redraw(); };
  const renderLayers = (): void => {
    if (!terr && !cons && !(world.deposits ?? []).length) { layerRow.classList.add('mu-hide'); return; }
    const flip = (label: string, on: boolean, tip: string, change: () => void, dot?: number): HTMLElement => {
      const b = h<HTMLButtonElement>('button.mu-chip.mu-click.mu-map-layer', { type: 'button', class: on ? 'lapis' : '', tip, 'aria-pressed': String(on) },
        dot !== undefined ? h('i.mu-dot', { style: { background: cssColor(dot) } }) : null, label);
      b.addEventListener('click', () => { change(); touchLayers(); });
      return b;
    };
    const chips: HTMLElement[] = [];
    if (terr?.landsPolygon) chips.push(flip('Lands', layerState.borders, 'The lands of each place, coloured by the House that holds them', () => { layerState = { ...layerState, borders: !layerState.borders }; }));
    if (cons) chips.push(flip('Outposts', layerState.outposts, 'Named camps founded in the wild', () => { layerState = { ...layerState, outposts: !layerState.outposts }; }));
    if ((world.deposits ?? []).length) {
      chips.push(flip('Deposits', layerState.deposits, 'Where the ground holds iron, stone, clay, salt, silver and gold', () => { layerState = { ...layerState, deposits: !layerState.deposits }; }));
      if (layerState.deposits) for (const k of DEPOSIT_KINDS) chips.push(flip(DEPOSIT_NAME[k], layerState.kinds[k], `${DEPOSIT_NAME[k]} deposits`, () => { layerState = { ...layerState, kinds: { ...layerState.kinds, [k]: !layerState.kinds[k] } }; }, DEPOSIT_COLOR[k]));
    }
    replace(layerRow, chips);
  };

  const renderList = (): void => {
    const shown = searchRows(rows(), query, filter);
    replace(list, shown.length ? shown.map((r) => {
      const row = h('div.mu-li.click.mu-map-row', { class: r.id === selected ? 'sel' : '' },
        h('span.mu-map-kind', { style: { color: HEX(r.kingdomColor) } }, icon(SETTLEMENT_ICON[r.kind], 18)),
        h('div.mu-grow.mu-trunc', null, h('b', null, r.name), h('div.mu-tiny.mu-dim', null, `${kindWord(r.kind)} · ${r.kingdomName}`)),
        r.market ? icon('market', 14, 'mu-dim') : null,
        r.here ? chip('Here', 'lapis') : h('span.mu-small.mu-dim.mu-nowrap', null, distanceFrom(r)));
      row.addEventListener('click', () => select(r.id, true));
      return row;
    }) : [empty('No such place is known.')]);
  };

  /** Whose lands a settlement's are, in words and colour. */
  const landsOf = (id: number): { text: string; color: number; house: string | null } => {
    const s = world.settlements.find((x) => x.id === id);
    const owner = terr?.ownerOf?.(id);
    const house = owner && owner.house ? sim.state.houses.get(owner.house) : undefined;
    const fallback = kingdomOf(s?.kingdom ?? -1).color;
    return { text: whoseLands(ctx.placeName(id), house?.name ?? null), color: houseColor(house?.heraldry?.field, fallback), house: house?.name ?? null };
  };

  const renderDetail = (): void => {
    const t = ctx.player.travel();
    if (t) {
      const v = travelView(t, (id) => ctx.placeName(id));
      const b = bar('lapis', v.progress);
      replace(detail,
        h('div.mu-map-journey', null,
          h('div.mu-row.mu-gap-8', null, icon('signpost', 20), h('b.mu-big', null, v.title)),
          b.el,
          h('div.mu-row.mu-between.mu-small', null, h('span', null, v.remaining), h('span.mu-num', null, `${Math.round(v.progress * 100)}%`)),
          v.encounter ? h('div.mu-vermilion.mu-bold.mu-small', null, `${v.hostile ? 'Hostile: ' : ''}${v.encounter}`) : null,
          h('div.mu-row.mu-gap-6', null,
            v.phase === 'encounter' ? button('Journey options', { variant: 'primary', icon: 'signpost', onClick: () => ctx.open({ panel: 'encounter' }) })
              : button('Cancel journey', { variant: 'danger', icon: 'cross', onClick: () => { ctx.player.cancelTravel(); renderDetail(); } }))));
      return;
    }
    if (selectedDeposit >= 0) { renderDeposit(); return; }
    if (selected < 0) { replace(detail, h('p.mu-dim.mu-ital.mu-small', { style: { padding: '12px 16px' } }, 'Choose a place in the list, or click one on the map.')); return; }
    const c = settlementCard(sim, selected);
    const row = rows().find((r) => r.id === selected);
    if (!c || !row) return;
    const lord = c.lord ? ctx.nameOf(c.lord) : '';
    const lands = landsOf(c.id);
    const offer = ruleOffer(ctx.game, c.id);
    const works = (cons?.outposts() ?? []).filter((o) => o.settlement === c.id);
    const goods = ctx.eco.district?.(c.id);
    replace(detail,
      h('div.mu-map-place', null,
        h('div.mu-row.mu-between.mu-top', null,
          h('div', null, h('div.mu-map-place-name', null, c.name), h('div.mu-dim.mu-small', null, `${kindWord(c.kind as SettlementKind)} in ${c.county || c.kingdom}`)),
          h('span.mu-map-kind.big', { style: { color: HEX(row.kingdomColor) } }, icon(SETTLEMENT_ICON[row.kind], 30))),
        h('div.mu-row.mu-wrap.mu-gap-6', { style: { margin: '6px 0' } },
          chip(c.kingdom, '', 'crown'), c.market ? chip('Market town', 'lapis', 'market', marketDayText(c.id)) : null,
          terr?.ownerOf ? h('span.mu-chip', { tip: lands.text }, h('i.mu-dot', { style: { background: cssColor(lands.color) } }), lands.house ? `House ${lands.house}` : 'No House holds it') : null),
        h('dl.mu-kv', null,
          h('dt', null, 'People'), h('dd', null, `about ${thousands(c.population)} in ${plural(c.households, 'household')}`),
          lord ? h('dt', null, c.lordTitle || 'Lord') : null, lord ? h('dd', null, lord) : null,
          h('dt', null, 'Fortunes'), h('dd', null, prosperityWords(c.prosperity)),
          goods?.plenty.length ? h('dt', null, 'Plenty of') : null, goods?.plenty.length ? h('dd', { tip: 'Cheap to buy here, and worth carrying elsewhere' }, goods.plenty.join(', ')) : null,
          goods?.scarce.length ? h('dt', null, 'Short of') : null, goods?.scarce.length ? h('dd', { tip: 'Dear here: bring some and it sells well' }, goods.scarce.join(', ')) : null,
          works.length ? h('dt', null, 'Outposts') : null, works.length ? h('dd', null, works.map((o) => o.name).join(', ')) : null,
          h('dt', null, 'From you'), h('dd', null, row.here ? 'where you are' : `${distanceText(row.distance)} ${row.direction}`)),
        message ? h('div.mu-bad.mu-small.mu-bold', { style: { marginTop: '6px' } }, message) : null,
        h('div.mu-row.mu-gap-6.mu-wrap', { style: { marginTop: '10px' } },
          button(row.here ? 'You are here' : 'Travel there', { variant: 'primary', size: 'big', icon: 'signpost', disabled: row.here, tip: 'By the road, quickly: what happens on the way may stop you', onClick: () => travel(c.id) }),
          row.here ? null : button('Mark it', { icon: 'flag', tip: 'Set your marker here and find your own way', onClick: () => { const s = world.settlements.find((p) => p.id === c.id); if (s) port.mark(s.x, s.z, s.name); } }),
          row.here ? button('Jobs here', { icon: 'hammer', onClick: () => ctx.open({ panel: 'jobs', settlement: c.id }) }) : null),
        h('div.mu-row.mu-gap-6.mu-wrap', { style: { marginTop: '6px' } },
          hero ? null : button('People here', { icon: 'users', tip: 'Everyone who lives in this place, by calling: live as any of them', onClick: () => showPeople(c.id) }),
          offer ? button(offer.label, { icon: 'crown', tip: offer.tip, onClick: () => { ctx.close(); ctx.open(offer.request); } }) : null,
          hero ? null : attackButton(c.id, c.name, lands.house))));
  };

  /**
   * Owner's pass (Dec 2026): an attack on any place that is not your own, straight from its card on the map (before, only a hostile
   * House's seat could be attacked, from a page of the ruler's seat). Your host is raised, marches, and you ride with it; the campaign
   * shows the march, the camp and the battle. Refusals say why (no men to raise, a campaign under way, a journey).
   */
  const attackButton = (id: number, name: string, holder: string | null): HTMLElement | null => {
    const campaign = (ctx.game as unknown as { campaign?: { plan(target: number): { ok: boolean; reason?: string } } }).campaign;
    const me = sim.state.persons.get(ctx.playerId());
    const mine = me ? sim.state.houses.get(me.house)?.name ?? null : null;
    if (!campaign || !holder || holder === mine) return null;
    return button('Attack this place', {
      icon: 'swords', variant: 'danger', tip: `Raise your host and march on ${name}, held by House ${holder}. You ride with it.`,
      onClick: () => ctx.confirm({
        title: `Attack ${name}?`,
        text: `Your banners are raised and your host marches on ${name}. It means a feud with House ${holder}: they will answer in kind. You ride with your men.`,
        confirmLabel: 'Raise the host', cancelLabel: 'Not yet', danger: true,
        onConfirm: () => {
          const r = campaign.plan(id);
          if (r.ok) { ctx.say('info', `Your host marches on ${name}.`); ctx.close(); } else { message = r.reason ?? 'Your host cannot march.'; renderDetail(); }
        },
      }),
    });
  };

  // ---- a deposit's card
  const renderDeposit = (): void => {
    const d = (world.deposits ?? []).find((x) => x.id === selectedDeposit);
    if (!d) { selectedDeposit = -1; renderDetail(); return; }
    const kind = d.kind as DepositKind;
    const lands = d.settlement >= 0 ? landsOf(d.settlement) : null;
    const outpost = (cons?.outposts() ?? []).find((o) => o.deposit === d.id);
    const scope = cons?.scope(ctx.playerId());
    const mayFound = !!scope?.outposts && d.settlement < 0;
    const mayDig = !!scope && (scope.outposts || (d.settlement >= 0 && scope.settlements.includes(d.settlement)));
    replace(detail,
      h('div.mu-map-place', null,
        h('div.mu-row.mu-between.mu-top', null,
          h('div', null, h('div.mu-map-place-name', null, `${DEPOSIT_NAME[kind]} deposit`), h('div.mu-dim.mu-small', null, `${richnessWords(d.richness)} · ${Math.round(d.radius * 2)} m across`)),
          h('span.mu-dep-badge', { style: { background: cssColor(DEPOSIT_COLOR[kind]) } }, icon(DEPOSIT_ICON[kind], 20))),
        h('p.mu-small.mu-ink2', { style: { margin: '6px 0' } }, lands ? lands.text : whoseLands(null, null)),
        h('p.mu-small.mu-dim', null, `${depositTip({ kind, richness: d.richness }, '', outpost?.name).split('\n').slice(-1)[0]}`),
        outpost ? h('p.mu-small.mu-bold', null, `${outpost.name} works it.`) : null,
        h('div.mu-row.mu-gap-6.mu-wrap', { style: { marginTop: '10px' } },
          mayDig && !outpost ? button(mayFound ? 'Found an outpost here' : 'Build a working here', {
            variant: 'primary', icon: 'hammer', tip: 'Builder mode, over this deposit with the right building chosen',
            onClick: () => { ctx.close(); ctx.open({ panel: 'ext', name: 'builder', data: { at: { x: d.x, z: d.z }, kind: DEPOSIT_WORKS[kind] } }); },
          }) : null,
          button('Close', { onClick: () => { selectedDeposit = -1; renderDetail(); } }))));
  };

  // ---- people here
  let peopleCache: { settlement: number; rows: PeopleRow[]; ruler: number } | null = null;
  let peopleQuery = '';
  let peopleGroup: RoleGroup | 'all' = 'all';

  const peopleOf = (settlement: number): { rows: PeopleRow[]; ruler: number } => {
    if (peopleCache && peopleCache.settlement === settlement) return peopleCache;
    const ruler = ctx.game.realm?.rulerOf(settlement) ?? 0;
    peopleCache = { settlement, rows: peopleOfSettlement(sim.state, settlement, sim.absDay, ruler), ruler };
    return peopleCache;
  };

  const showPeople = (settlement: number): void => {
    selected = settlement;
    view = 'people';
    peopleQuery = '';
    peopleGroup = 'all';
    peopleCache = null;
    applyView();
  };

  const renderPeople = (): void => {
    const { rows: all, ruler } = peopleOf(selected);
    const counts = groupCounts(all);
    const found = searchPeople(all, peopleQuery, peopleGroup, 60);
    const name = ctx.placeName(selected);
    const offer = ruleOffer(ctx.game, selected);
    const input = h<HTMLInputElement>('input.mu-input.mu-grow', { type: 'search', placeholder: `Search the people of ${name}…`, 'aria-label': 'Search people', value: peopleQuery });
    input.addEventListener('input', () => { peopleQuery = input.value; refill(); });
    const chips = h('div.mu-map-pchips');
    for (const g of ROLE_GROUPS) {
      if (g.id !== 'all' && !counts[g.id]) continue;
      const b = h<HTMLButtonElement>('button.mu-chip.mu-click', { type: 'button', class: g.id === peopleGroup ? 'lapis' : '' }, g.label, h('b', null, String(counts[g.id])));
      b.addEventListener('click', () => { peopleGroup = g.id; renderPeople(); });
      chips.append(b);
    }
    const body = h('div.mu-map-plist.mu-scroll');
    const refill = (): void => {
      const f = searchPeople(all, peopleQuery, peopleGroup, 60);
      replace(body, f.rows.length ? [...f.rows.map((r) => personRow(r, r.id === ruler)), f.total > f.rows.length ? h('p.mu-tiny.mu-dim', { style: { padding: '8px 12px' } }, `${thousands(f.total - f.rows.length)} more: search by name or calling to narrow it down.`) : null] : [empty('No one by that name or calling lives here.')]);
    };
    refill();
    replace(peopleEl,
      h('div.mu-map-phead', null,
        button('Places', { size: 'small', icon: 'chev_left', onClick: () => { view = 'places'; applyView(); } }),
        h('div.mu-grow', null, h('b.mu-big', null, `People of ${name}`), h('div.mu-tiny.mu-dim', null, `${thousands(all.length)} living there${found.total !== all.length ? ` · ${thousands(found.total)} shown` : ''}`)),
        offer ? button(offer.self ? 'Seat' : 'Rule', { size: 'small', icon: 'crown', tip: offer.tip, onClick: () => { ctx.close(); ctx.open(offer.request); } }) : null),
      h('div.mu-row.mu-gap-6', { style: { padding: '0 26px 6px 28px' } }, input),
      h('div', { style: { padding: '0 26px 6px 28px' } }, chips),
      body);
  };

  const personRow = (r: PeopleRow, ruler: boolean): HTMLElement => {
    const row = h('div.mu-li.mu-map-prow', null,
      h('div.mu-grow.mu-trunc', null, h('b', null, r.name), h('div.mu-tiny.mu-dim.mu-trunc', null, `${r.role} · ${r.age}${ruler ? ' · rules here' : ''}`)),
      ruler ? chip('rules', 'gold', 'crown') : null,
      button('Live as', { size: 'small', icon: 'user', tip: `Take over ${r.name} and go on as them`, onClick: () => { ctx.close(); ctx.open({ panel: 'ext', name: 'liveAs', id: r.id, data: { reason: 'choose' } }); } }));
    return row;
  };

  const applyView = (): void => {
    const people = view === 'people';
    list.classList.toggle('mu-hide', people);
    topEl.classList.toggle('mu-hide', people);
    detail.classList.toggle('mu-hide', people);
    peopleEl.classList.toggle('mu-hide', !people);
    if (people) renderPeople(); else renderList();
    renderDetail();
  };

  function select(id: number, focus = false): void {
    selected = id;
    selectedDeposit = -1;
    message = '';
    const c = world.settlements.find((s) => s.id === id);
    if (c && focus) port.focus(c.x, c.z);
    if (drawerOut) { renderList(); renderDetail(); }
    port.redraw();
  }

  function travel(id: number): void {
    const r = ctx.player.travelTo(id);
    if (!r.ok) { message = r.reason ?? 'You cannot go there now.'; ctx.say('warn', message); renderDetail(); return; }
    ctx.say('info', `You set out for ${ctx.placeName(id)}.`);
    ctx.close();
  }

  // whose lands they are, for the map's colours
  let colours = new Map<number, number>();
  let coloursVer = -1;
  const colourOf = (id: number): number => {
    const v = terr?.version() ?? 0;
    if (v !== coloursVer) { colours = new Map(); coloursVer = v; }
    let c = colours.get(id);
    if (c === undefined) {
      const owner = terr?.ownerOf?.(id);
      const house = owner && owner.house ? sim.state.houses.get(owner.house) : undefined;
      const s = world.settlements.find((x) => x.id === id);
      c = houseColor(house?.heraldry?.field, kingdomOf(s?.kingdom ?? -1).color);
      colours.set(id, c);
    }
    return c;
  };

  renderFilters();
  renderLayers();
  const refreshDetail = every(0.5, () => { if (drawerOut && ctx.player.travel()) renderDetail(); });
  toggle(drawerOut);

  return {
    el, layers: () => layerState, selected: () => selected, deposit: () => selectedDeposit,
    isOpen: () => drawerOut, toggle, select, travel, colourOf,
    selectDeposit: (id) => { selectedDeposit = id; view = 'places'; toggle(true); },
    tick: (now) => refreshDetail(now),
  };
}
