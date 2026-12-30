// The in-game HUD: player plate, date/time dial and speed controls, interact prompt, action bar,
// message feed, gain chips, travel card, sleep/wait fade, danger vignette and the hotkey dock.
// It repaints only what changed (binders cache the last value), so it costs next to nothing per frame.
import { RANK_NAMES } from '../../core/domain';
import { hudPartFactories, type HudPart } from '../core/extHud';
import { SEASON_NAMES } from '../../core/time';
import { dayPart } from '../../sim/calendar';
import { roleLabel } from '../../sim/careers';
import type { Speed } from '../../core/time';
import { h, replace, textBinder, classBinder, attrBinder } from '../core/dom';
import { clockText, dayPartLabel, formatMoney, minuteOfDay, pct } from '../core/format';
import type { Feed, FeedLine, GainChip } from '../core/feed';
import { LOAD_FELT } from '../../sim/load';
import { NEED_ORDER, actionView, dayFlags, jobBarView, healthLevel, needViews, promptView, secondsText, travelView, type NeedView } from '../core/hudModel';
import { icon, type IconName } from '../core/icons';
import { DOCK_ENTRIES, type DockEntry, type PanelRequest } from '../core/requests';
import { dockBadges, hasModule, isHeroRun } from '../core/modules';
import type { GameServices, UiHost } from '../types';
import { bar, button, chip, keycap, type BarHandle } from '../components/widgets';
import { settlementCard } from '../../sim/api';
import { fullName } from '../../sim/state';
import { arrivedAt, showPlace } from '../core/finder';
import type { PinStore } from '../core/pins';
import { foldButton, isCollapsed } from '../core/collapse';
import { Dial } from './dial';
import type { Toasts } from './toasts';
import type { Guide } from './guide';
import { ArrivalCard } from './arrival';
import { stepAt, stepEnds } from '../core/stepModel';
import { roleAndRank, styledName } from '../core/titles';
import { Banner } from './banner';
import { Compass } from './compass';
import { Destination } from './destination';
import { EdgeArrows } from './edgearrows';
import { HoverCard } from './hover';
import { craftLine, craftOf } from '../../world/crafts';
import { Minimap } from './minimap';
import { NavState } from './navstate';
import { Tracker } from './tracker';
import { WhatNow } from './whatnow';
import { GAME_SECONDS } from '../../sim/actions';
import { MiniGameView } from './minigame';
import { keyLabel } from '../core/controls';

export interface HudDeps {
  game(): GameServices | null;
  host: UiHost;
  feed: Feed;
  toasts: Toasts;
  guide: Guide;
  open(req: PanelRequest): void;
  isOpen(id: string): boolean;
  say(kind: 'info' | 'warn', text: string): void;
  placeName(id: number): string;
  /** The journey just ran into an encounter. */
  onEncounter?(): void;
  // ---- clarity pass ----
  /** Places the player asked to be shown (the journal's Find, "What now?"). */
  pins: PinStore;
  /** Screen pixels per interface pixel (the interface scale setting). */
  scale(): number;
  nameOf(id: number): string;
}

const NEED_ICON: Record<NeedView['id'], IconName> = { hunger: 'bread', thirst: 'drop', rest: 'moon_z', warmth: 'flame', mood: 'face' };
const SPEEDS: readonly Speed[] = [1, 3, 8];

/** Where a great city stands, after its name (world/greatsites.ts). */
const LIES = { water: 'on the water', mountain: 'cut into the mountain', plain: 'on the plain' } as const;
const GROUND = { water: 'the city on the water', mountain: 'the city in the mountain', plain: 'the city of the plain' } as const;

export class Hud {
  readonly el = h('div.mu-hud');

  // clarity pass: the stacked columns and the guidance pieces (CLARITY §2, §3, §5)
  readonly nav = new NavState();
  private readonly leftCol = h('div.mu-hud-left');
  private readonly rightCol = h('div.mu-hud-right');
  readonly tracker: Tracker;
  readonly whatNow: WhatNow;
  private readonly compass = new Compass();
  private readonly minimap: Minimap;
  private readonly edge = new EdgeArrows();
  readonly banner = new Banner();
  /** Civilization pass: "who you are now", after taking up another life. */
  readonly arrival: ArrivalCard;
  private readonly hoverCard = new HoverCard();
  private readonly dest = new Destination();
  private readonly dayTypeEl = h('div.mu-hud-daytype');
  private lastSettlementId = -2;
  private lastBannerId = -1;
  private lastBannerAt = -1000;
  private clockNow = 0;
  /** The first settlement of a new run is announced by the intro card, not the banner. */
  suppressBanner = false;

  // player plate
  private readonly plate = h('div.mu-hud-player.mu-plate');
  private readonly nameEl = h('span.mu-hud-name');
  private readonly metaEl = h('div.mu-hud-meta');
  private readonly moneyEl = h('span');
  private readonly hpBar: BarHandle = bar('hp');
  private readonly stBar: BarHandle = bar('sta');
  private readonly foodBar: BarHandle = bar('food');
  private readonly foodNum = h('span.mu-hud-num');
  private readonly foodRow = h('div.mu-hud-bar.mu-hud-food', { tip: 'Food. Below the half you are hungry, and soon weak with it. Four days without kills.' });
  private lastFood = -1;
  private readonly drinkBar: BarHandle = bar('drink');
  private readonly drinkNum = h('span.mu-hud-num');
  private readonly drinkRow = h('div.mu-hud-bar.mu-hud-drink', { tip: 'Drink. Below the half you are thirsty, and soon weak with it. A day and a half without kills.' });
  private lastDrink = -1;
  private readonly packNum = h('span.mu-num');
  private readonly packChip = h('span.mu-hud-pack.mu-hide', { tip: 'What you carry slows you and costs you breath. Beside your horse, B opens her saddlebags.' });
  private lastPack = '';
  private readonly hpNum = h('span.mu-hud-num');
  private readonly stNum = h('span.mu-hud-num');
  private readonly needEls = new Map<NeedView['id'], HTMLElement>();
  private readonly perkBadge = h<HTMLButtonElement>('button.mu-hud-perk.mu-hide', { type: 'button' });
  /** The wound mark (civilization pass): the wounds are a page of the character sheet, and this is the way to it from the plate. */
  private readonly woundMark = h<HTMLButtonElement>('button.mu-hud-wound.mu-hide', { type: 'button', 'aria-label': 'Wounds' });
  private lastWoundKey = '';

  // clock plate
  private readonly clockPlate = h('div.mu-hud-clock');
  private readonly dial = new Dial(54);
  private readonly dateEl = h('span.mu-hud-date');
  private readonly timeEl = h('span.mu-hud-time');
  private readonly partEl = h('span.mu-hud-part');
  private readonly flagsEl = h('div.mu-hud-flags');
  private readonly placeEl = h('div.mu-hud-place');
  private readonly speedBtns: HTMLButtonElement[] = [];
  private readonly pauseBtn = h<HTMLButtonElement>('button.mu-hud-speed.pause', { type: 'button', tip: 'Pause (P)', 'aria-label': 'Pause' }, icon('pause', 14));
  private readonly badgesEl = h('div.mu-hud-badges');
  /** The speed the world runs at, when it is not 1× (the minimal clock line). */
  private readonly speedTag = h('span.mu-hud-speedtag');
  private readonly dangerChip = h('div.mu-hud-danger-chip.mu-hide', { tip: 'A hostile is near: fast speeds and sleeping are refused.' }, icon('swords', 15), 'Danger nearby');

  // centre-bottom
  private readonly gainsEl = h('div.mu-hud-gains');
  private readonly actionEl = h('div.mu-hud-action.mu-hide');
  private readonly actionLabel = h('span');
  private readonly actionSecs = h('span.mu-num');
  private readonly actionBar: BarHandle = bar('gold');
  /** Hands-on work (CIV §8): the step the bout is in, with the steps as ticks on the bar and pips under it. */
  private readonly actionStep = h('div.mu-hud-action-step.mu-hide');
  private readonly actionStepLabel = h('span.mu-hud-action-steplabel');
  private readonly actionStepPips = h('span.mu-hud-action-pips');
  private readonly setStepLabel = textBinder(this.actionStepLabel);
  /** Work pass (docs/WORK.md): which bout of the job it is ("Bout 1 of 2 · Q stops"). */
  private readonly actionBout = h('div.mu-hud-action-bout');
  private readonly setActionBout = textBinder(this.actionBout);
  private stepsKey = '';
  private stepIndex = -1;
  private readonly promptEl = h('div.mu-hud-prompt.mu-hide');
  private readonly promptKey = keycap('E');
  /** The swing into the saddle (player/mountTry.ts): a needle runs along the bar; F in the gold throws the leg over. */
  private readonly mountGold = h('div.mu-mountqte-gold');
  private readonly mountNeedle = h('div.mu-mountqte-needle');
  private readonly mountEl = h('div.mu-mountqte', { 'aria-live': 'polite' },
    h('div.mu-mountqte-label', null, 'Swing up: press ', keycap('F'), ' in the gold'),
    h('div.mu-mountqte-track', null, this.mountGold, this.mountNeedle));
  private mountShown = false;
  private readonly promptLabel = h('span.mu-hud-prompt-label');
  private readonly promptTarget = h('span.mu-hud-prompt-target');
  private readonly promptReason = h('div.mu-hud-prompt-reason');

  // feed, dock, travel, overlays
  private readonly feedEl = h('div.mu-feed');
  /** The lines themselves; the bar under them folds the feed away to a count of messages. */
  private readonly feedList = h('div.mu-feed-list');
  private readonly feedCount = h('span.mu-feed-bar-count');
  private readonly feedBar = h('div.mu-feed-bar.mu-hide');
  private readonly feedLines = new Map<number, { el: HTMLElement; count: HTMLElement; shown: number }>();
  private readonly dockEl = h('div.mu-dock.mu-plate');
  /** A hero with hosts to send has the war map in his bar too (sim/hero/marshal.ts). */
  private readonly warBtn = h<HTMLButtonElement>('button.mu-dockbtn.mu-dock-primary.mu-dock-war.mu-hide', { type: 'button', tip: 'The war map', 'aria-label': 'The war map' }, icon('flag', 19), h('i.mu-dock-key', null, keyLabel('KeyC')));
  private readonly dockBtns = new Map<string, HTMLButtonElement>();
  private readonly dockEntries = new Map<string, DockEntry>();
  private readonly dockSeps: HTMLElement[] = [];
  private readonly travelEl = h('div.mu-hud-travel.mu-plate.mu-hide');
  private readonly travelTitle = h('div.mu-hud-travel-title');
  private readonly travelBar: BarHandle = bar('lapis');
  private readonly travelRemaining = h('span');
  private readonly travelPct = h('span.mu-num');
  private readonly travelEncounter = h('div.mu-hud-travel-enc.mu-hide');
  private readonly travelBtns = h('div.mu-row.mu-gap-6');
  private readonly dangerEl = h('div.mu-hud-danger');
  private readonly sleepEl = h('div.mu-hud-sleep');
  private readonly sleepTitle = h('div.mu-hud-sleep-title');
  private readonly sleepTime = h('div.mu-hud-sleep-time');
  private readonly savedEl = h('div.mu-hud-saved', null, icon('quill', 15), 'Saved');
  /** "+ letter": a bird has brought one (it is under U). */
  private readonly letterEl = h('div.mu-hud-saved.mu-hud-letter', null, icon('scroll', 17), '+ letter', h('kbd', null, 'U'));

  // fighting: reticle, hit flash, the "you are down" state, the blood bar
  private readonly reticle = h('div.mu-reticle.mu-hide', { 'aria-hidden': 'true' }, h('i.ring'), h('i.dot'), h('i.tick.t'), h('i.tick.b'), h('i.tick.l'), h('i.tick.r'));
  private readonly hitFlash = h('div.mu-hud-hit');
  private readonly downEl = h('div.mu-hud-down');
  private readonly downText = h('div.mu-hud-down-text');
  private readonly bloodRow = h('div.mu-hud-bar.mu-hud-blood.mu-hide', { tip: 'Blood: bleeding wounds drain it; bind them (Tab, Wounds)' });
  private readonly bloodBar: BarHandle = bar('vermilion');
  private readonly bloodNum = h('span.mu-hud-num');
  private readonly stRow = h('div.mu-hud-bar', { tip: 'Stamina' });
  /** "Weapon drawn": what the mouse does now and how to put it away (clarity pass). */
  private lastHitSeq = -1;

  // cached values
  private readonly setName = textBinder(this.nameEl);
  private readonly setMeta = textBinder(this.metaEl);
  private readonly setMoney = textBinder(this.moneyEl);
  private readonly setHpNum = textBinder(this.hpNum);
  private readonly setStNum = textBinder(this.stNum);
  private readonly setDate = textBinder(this.dateEl);
  private readonly setTime = textBinder(this.timeEl);
  private readonly setPart = textBinder(this.partEl);
  private readonly setActionLabel = textBinder(this.actionLabel);
  private readonly setActionSecs = textBinder(this.actionSecs);
  private readonly setPromptKey = textBinder(this.promptKey);
  private readonly setPromptLabel = textBinder(this.promptLabel);
  private readonly setPromptTarget = textBinder(this.promptTarget);
  private readonly setPromptReason = textBinder(this.promptReason);
  private readonly setTravelTitle = textBinder(this.travelTitle);
  private readonly setTravelRemaining = textBinder(this.travelRemaining);
  private readonly setTravelPct = textBinder(this.travelPct);
  private readonly setSleepTitle = textBinder(this.sleepTitle);
  private readonly setSleepTime = textBinder(this.sleepTime);
  private readonly dangerOn = classBinder(this.el, 'danger');
  private readonly sleepOn = classBinder(this.sleepEl, 'on');
  private readonly promptDisabled = classBinder(this.promptEl, 'disabled');
  private readonly setNeedTip: Map<string, (v: string | null) => void> = new Map();

  private lastMoney = NaN;
  private lastHp = NaN;
  private lastHpMax = NaN;
  private lastSt = NaN;
  private lastStMax = NaN;
  private lastMinute = -1;
  private lastSpeedKey = '';
  private lastFlagsKey = '';
  private lastSlow = -10;
  private lastArrival = -10;
  private hudS = '';
  private lastFeedSig = '';
  private lastPlace = '';
  private lastPerkCount = -1;
  private lastTravelPhase = '';
  private lastNeedSig = '';
  /** The newest letter seen (-1: not looked yet), and until when its mark shows. */
  private lastLetter = -1;
  private letterUntil = 0;
  private savedUntil = 0;
  /** The work mini-game over the action bar (its strokes go to the action runner). */
  readonly mini = new MiniGameView((score) => { const g = this.deps.game(); if (g) g.sim.actions.perform(g.sim.state.run.playerId, score); });
  private lastFrame = 0;
  private promptShown = false;
  private skipLabel = '';
  private needScratch: NeedView[] = [];

  private readonly extParts: HudPart[] = [];

  constructor(private readonly deps: HudDeps) {
    const feedFold = foldButton('feed', 'the messages', () => { this.lastFeedSig = ''; this.paintFeedFold(); });
    this.feedBar.append(icon('scroll', 12), this.feedCount, feedFold);
    this.feedBar.addEventListener('click', () => feedFold.click());
    this.feedEl.append(this.feedList, this.feedBar);
    this.tracker = new Tracker({
      game: () => deps.game(), nav: this.nav, nameOf: (id) => deps.nameOf(id),
      openJournal: () => deps.open({ panel: 'journal' }), whatNow: () => this.whatNow.toggle(), open: (req) => deps.open(req),
    });
    this.whatNow = new WhatNow({
      game: () => deps.game(), nav: this.nav, show: (spot) => { showPlace(deps.game(), deps.pins, spot); }, say: (text) => deps.say('info', text),
      openJournal: () => deps.open({ panel: 'journal' }),
    });
    this.minimap = new Minimap({ game: () => deps.game(), nav: this.nav, openMap: () => deps.open({ panel: 'map' }) });
    this.arrival = new ArrivalCard({ game: () => deps.game(), openJournal: () => deps.open({ panel: 'journal' }) });
    // civilization pass: HUD parts registered by module UI files (src/ui/core/extHud.ts)
    for (const [name, make] of hudPartFactories()) {
      try {
        const part = make({ game: () => deps.game(), host: deps.host, open: (req) => deps.open(req), isOpen: (id) => deps.isOpen(id), say: (k, t) => deps.say(k, t), scale: () => deps.scale() });
        this.extParts.push(part);
        this.el.append(part.el);
      } catch (err) {
        console.error(`HUD part "${name}" failed to build`, err);
      }
    }
    this.buildPlate();
    this.buildClock();
    this.buildCenter();
    this.buildDock();
    this.buildTravel();
    this.sleepEl.append(
      h('div.mu-hud-sleep-card', null,
        icon('moon_z', 38), this.sleepTitle, this.sleepTime,
        button('Wake up', { onClick: () => this.cancelSkip(), icon: 'sun', variant: 'primary' }),
        h('div.mu-dim.mu-small', null, keycap('Esc', true), ' also wakes you')),
    );
    this.leftCol.append(this.plate, this.arrival.el, this.tracker.el, this.whatNow.el, this.deps.guide.el);
    this.rightCol.append(this.clockPlate, this.minimap.el);
    this.el.append(
      this.leftCol, this.rightCol, this.compass.el, this.breathEl, this.banner.el, this.dangerEl, this.deps.toasts.el, this.travelEl, this.edge.el, this.dest.el,
      this.gainsEl, this.mini.el, this.actionEl, this.promptEl, this.feedEl, this.dockEl, this.savedEl, this.letterEl, this.reticle, this.hitFlash, this.downEl,
      this.hoverCard.el, this.sleepEl, this.mountEl,
    );
    this.downEl.append(h('div.mu-hud-down-card', null, icon('skull', 30), h('div.mu-hud-down-title', null, 'You are down'), this.downText));
  }

  // ---------------------------------------------------------------- construction

  private buildPlate(): void {
    const money = h('span.mu-chip.gold.mu-hud-money', null, icon('coin', 14), this.moneyEl);
    const needs = h('div.mu-hud-needs');
    for (const id of NEED_ORDER) {
      const el = h('span.mu-need.ok', { tip: id }, icon(NEED_ICON[id], 17));
      this.needEls.set(id, el);
      this.setNeedTip.set(id, attrBinder(el, 'data-tip'));
      needs.appendChild(el);
    }
    this.bloodRow.append(icon('drop', 15, 'blood'), this.bloodBar.el, this.bloodNum);
    this.stRow.append(icon('bolt', 15, 'sta'), this.stBar.el, this.stNum);
    this.foodRow.append(icon('bread', 15, 'food'), this.foodBar.el, this.foodNum);
    this.drinkRow.append(icon('drop', 15, 'drink'), this.drinkBar.el, this.drinkNum);
    this.perkBadge.append(icon('star_f', 14), h('span', null, 'Perk ready'));
    this.perkBadge.addEventListener('click', () => this.openPerk());
    this.woundMark.addEventListener('click', () => this.deps.open({ panel: 'character', tab: 'wounds' }));
    this.packChip.append(icon('bag', 13), this.packNum);
    this.plate.append(
      h('div.mu-hud-namerow', null, this.nameEl, money),
      this.metaEl,
      h('div.mu-hud-bar', { tip: 'Health' }, icon('heart', 15, 'hp'), this.hpBar.el, this.hpNum),
      this.bloodRow,
      this.stRow,
      this.foodRow,
      this.drinkRow,
      h('div.mu-row.mu-between.mu-hud-lower', null, needs, h('div.mu-row.mu-gap-6', null, this.packChip, this.woundMark, this.perkBadge)),
    );
  }

  private buildClock(): void {
    const mkSpeed = (label: string, tip: string, speed: Speed): HTMLButtonElement => {
      const b = h<HTMLButtonElement>('button.mu-hud-speed', { type: 'button', tip, 'aria-label': tip }, label);
      b.addEventListener('click', () => this.setSpeed(speed));
      this.speedBtns.push(b);
      return b;
    };
    this.pauseBtn.addEventListener('click', () => this.togglePause());
    this.clockPlate.addEventListener('click', (e) => { if (!(e.target as Element).closest('button')) this.deps.open({ panel: 'journal', tab: 'today' }); });
    this.clockPlate.classList.add('mu-click');
    // owner's pass (Dec 2026): the clock is one small line of plain text over the world, no card: the time, the part of the day and the
    // date, a speed tag when the world runs fast, and the badges (paused, action time, danger) only while they hold. The speeds are on
    // 1 / 2 / 3 and P; the day, the place and the speed buttons are kept for the journal's Today page (a click on the line opens it).
    void mkSpeed;
    this.clockPlate.append(
      h('div.mu-hud-clockline', { tip: 'A day lasts thirty minutes at normal speed. Four days make a season, sixteen a year. Speeds: 1, 2, 3; P pauses. Click for today in the journal.' },
        this.timeEl, this.partEl, h('span.mu-hud-clocksep', null, '·'), this.dateEl, this.speedTag),
      this.badgesEl,
      this.dangerChip,
    );
  }

  private buildCenter(): void {
    this.actionStep.append(this.actionStepLabel, this.actionStepPips);
    this.actionEl.append(h('div.mu-hud-action-top', null, this.actionLabel, this.actionSecs), this.actionBar.el, this.actionBout, this.actionStep);
    this.promptEl.append(
      h('div.mu-hud-prompt-main', null, this.promptKey, this.promptLabel, h('span.mu-hud-prompt-dot', null, '·'), this.promptTarget),
      this.promptReason,
    );
  }

  private buildDock(): void {
    let lastGroup = '';
    let morePlaced = false;
    const more = h<HTMLButtonElement>('button.mu-dockbtn.mu-dock-moretoggle', { type: 'button', tip: 'More: people, war, character, family, ledger, chronicle, rest, requests, techniques, politics', 'aria-label': 'More' }, icon('plus', 19));
    const setExpanded = (on: boolean): void => {
      this.dockEl.classList.toggle('expanded', on);
      more.classList.toggle('on', on);
      try { localStorage.setItem('mu.dock.expanded', on ? '1' : '0'); } catch { /* private mode */ }
    };
    more.addEventListener('click', () => setExpanded(!this.dockEl.classList.contains('expanded')));
    for (const d of DOCK_ENTRIES) {
      if (!d.primary && !morePlaced) {
        // the core buttons first, then the fold: everything else waits behind *More*
        this.dockEl.appendChild(more);
        morePlaced = true;
      }
      if (lastGroup && d.group !== lastGroup) {
        const sep = h('span.mu-dock-break');
        this.dockSeps.push(sep);
        this.dockEl.appendChild(sep);
      }
      lastGroup = d.group;
      const b = h<HTMLButtonElement>(d.primary ? 'button.mu-dockbtn.mu-dock-primary' : 'button.mu-dockbtn.mu-dock-more', { type: 'button', tip: `${d.label}  (${d.key})`, 'aria-label': d.label },
        icon(dockIcon(d), 19), h('i.mu-dock-key', null, d.key));
      b.addEventListener('click', () => this.deps.open(d.request));
      this.dockBtns.set(d.panelId, b);
      this.dockEntries.set(d.panelId, d);
      this.dockEl.appendChild(b);
    }
    const menu = h<HTMLButtonElement>('button.mu-dockbtn.mu-dock-menu', { type: 'button', tip: 'Menu  (Esc)', 'aria-label': 'Menu' }, icon('cog', 19), h('i.mu-dock-key', null, 'Esc'));
    menu.addEventListener('click', () => this.deps.open({ panel: 'pause' }));
    this.dockEl.append(this.warBtn, menu);
    this.warBtn.addEventListener('click', () => this.deps.open({ panel: 'ext', name: 'warmap' }));
    let saved = false;
    try { saved = localStorage.getItem('mu.dock.expanded') === '1'; } catch { /* private mode */ }
    setExpanded(saved);
  }

  /** Hides the buttons of modules this run does not have, and puts the little count dots on the others. */
  private updateDock(game: GameServices): void {
    const sim = game.sim;
    const hero = isHeroRun(sim);
    if (this.dockEl.classList.contains('hero-bar') !== hero) {
      this.dockEl.classList.toggle('hero-bar', hero);
      this.el.classList.toggle('mu-hero-run', hero);
      this.dockBtns.get('journal')?.setAttribute('data-tip', hero ? 'The story: chapters, side quests and the chronicle  (U)' : 'Journal: tasks, the day, people, places  (O)');
    }
    const war = hero && !!(sim.services.hero as { command?: { open(): boolean } } | undefined)?.command?.open();
    this.warBtn.classList.toggle('mu-hide', !war);
    const badges = dockBadges(sim, sim.state.run.playerId);
    // dangers on the lands are marked on the ruler's button
    const dangers = this.tracker.dangers();
    if (dangers > 0) badges.set('ruler', { count: dangers, tone: 'vermilion' });
    let anyRealm = false;
    for (const [pid, b] of this.dockBtns) {
      const d = this.dockEntries.get(pid) as DockEntry;
      const present = hasModule(sim, d.needs) && (!hero || !!d.heroBar);
      b.classList.toggle('mu-hide', !present);
      if (present && d.group === 'realm') anyRealm = true;
      b.classList.toggle('on', this.deps.isOpen(pid));
      const badge = badges.get(d.id);
      let dot = b.querySelector('.mu-dockdot');
      if (!badge || !present) { dot?.remove(); b.classList.remove('alert'); continue; }
      if (!dot) { dot = h('span.mu-dockdot'); b.appendChild(dot); }
      dot.textContent = badge.count > 9 ? '9+' : String(badge.count);
      dot.className = `mu-dockdot ${badge.tone}`;
      b.classList.toggle('alert', badge.tone === 'vermilion');
    }
    for (const sep of this.dockSeps) sep.classList.toggle('mu-hide', !anyRealm);
    this.dockEl.classList.toggle('compact', !anyRealm);
  }

  private buildTravel(): void {
    this.travelEl.append(
      h('div.mu-row.mu-gap-8', null, icon('signpost', 20), this.travelTitle),
      this.travelBar.el,
      h('div.mu-row.mu-between.mu-small', null, this.travelRemaining, this.travelPct),
      this.travelEncounter,
      this.travelBtns,
    );
  }

  // ---------------------------------------------------------------- commands

  private setSpeed(speed: Speed): void {
    const game = this.deps.game();
    if (!game) return;
    if (game.sim.clock.paused) game.sim.dispatch({ type: 'resume' });
    const r = game.sim.dispatch({ type: 'setSpeed', speed });
    if (!r.ok) {
      this.deps.say('warn', `Cannot hurry: ${r.reason ?? 'not now'}`);
      const btn = this.speedBtns[SPEEDS.indexOf(speed)];
      btn.classList.remove('refused');
      void btn.offsetWidth;
      btn.classList.add('refused');
    }
  }

  private togglePause(): void {
    this.deps.game()?.sim.dispatch({ type: 'togglePause' });
  }

  private cancelSkip(): void {
    this.deps.game()?.sim.dispatch({ type: 'cancelSkip' });
  }

  private openPerk(): void {
    const game = this.deps.game();
    if (!game) return;
    const choice = game.economy.perkChoices(game.sim.state.run.playerId)[0];
    if (choice) this.deps.open({ panel: 'perk', person: game.sim.state.run.playerId, skill: choice.skill });
  }

  /** Pops the little quill when the game saves. */
  flashSaved(now: number): void {
    this.savedUntil = now + 1.6;
    this.savedEl.classList.add('on');
  }

  /** Floating "+3 sheaves" chips above the prompt. */
  addGains(chips: readonly GainChip[]): void {
    for (const c of chips.slice(0, 5)) {
      const el = h('div.mu-hud-gain', null, icon(c.icon, 15), c.text);
      this.gainsEl.appendChild(el);
      el.addEventListener('animationend', () => el.remove());
      while (this.gainsEl.childElementCount > 6) this.gainsEl.firstElementChild?.remove();
    }
  }

  setVisible(v: boolean): void { this.el.classList.toggle('mu-hide', !v); }

  /** Fades the whole HUD out (birth reveal, death, game over). */
  setDimmed(on: boolean): void { this.el.classList.toggle('dimmed', on); }

  /** Clears transient state (new run, back to menu). */
  reset(): void {
    this.feedList.replaceChildren();
    this.feedLines.clear();
    this.gainsEl.replaceChildren();
    this.lastFeedSig = '';
    this.lastPerkCount = -1;
    this.lastMoney = NaN;
    this.lastMinute = -1;
    this.lastFlagsKey = '';
    this.lastSpeedKey = '';
    this.lastSlow = -10;
    this.lastPlace = '';
    this.lastSettlementId = -2;
    this.banner.hide();
    this.arrival.hide();
    this.whatNow.close();
    this.hoverCard.hide();
    this.sleepOn(false);
  }

  // ---------------------------------------------------------------- per-frame update

  update(now: number): void {
    const game = this.deps.game();
    if (!game) return;
    const sim = game.sim;
    const hud = game.player.hud();
    const clock = sim.view.clock();

    this.updateClock(clock, now);
    this.updatePlayer(hud);
    this.updatePrompt(hud);
    this.updateAction(game, hud);
    // `now` is the UI's clock in seconds (work pass: it was read as milliseconds, so the games' needles barely moved)
    const dt = this.lastFrame ? Math.min(0.1, Math.max(0, now - this.lastFrame)) : 0;
    this.lastFrame = now;
    // the game runs with the clock: paused, it waits
    // (work pass) a new bout is a new game, and so is a step of it that plays another (the cheese's stirring, then its
    // pressing); with steel drawn J and K are the weapon's, and Settings can switch the games off
    const run = hud?.action ? sim.actions.active(sim.state.run.playerId) : null;
    // (a thing done in a moment has no game; one that has a game has to be won: sim/actions.ts `demand`)
    const games = this.deps.host.settings().workGames !== false && !hud?.drawn && (run?.option.seconds ?? 0) >= GAME_SECONDS;
    this.mini.update(run && games ? { id: run.option.id, anim: hud?.action?.anim ?? run.option.anim ?? '', label: run.option.label, step: hud?.action?.step, serial: run.serial, seconds: run.option.seconds } : null, sim.clock.paused ? 0 : dt, sim.clock.paused);
    if (run && this.mini.demands) sim.actions.demand(run.actor);
    this.updateTravel(hud);
    this.updateMountTry(hud);
    this.updateBreath(hud);
    this.updateCombat(game, hud);
    this.updateOverlays(clock, hud);
    this.updateFeed(now);
    this.clockNow = now;
    this.updateGuidance(game, hud, now);
    this.arrival.update(now);
    // the card takes the column's room from the hints below it (they are for the first minutes of a life, and it lists the tasks)
    this.leftCol.classList.toggle('arrival-on', this.arrival.isOn());
    for (const part of this.extParts) {
      try { part.update(now); } catch (err) { console.error('HUD part failed', err); }
    }
    this.deps.guide.update(now);
    if (this.savedUntil && now > this.savedUntil) { this.savedUntil = 0; this.savedEl.classList.remove('on'); }

    if (now - this.lastSlow >= 0.5) {
      this.lastSlow = now;
      this.updateSlow(game);
    }
  }

  /** The compass, the minimap, the tracker, the screen-edge arrows, the destination ring and the cursor's tooltip. */
  private updateGuidance(game: GameServices, hud: ReturnType<GameServices['player']['hud']>, now: number): void {
    const nav = this.nav;
    nav.update(game, this.deps.host, this.deps.pins, now);
    if (now - this.lastArrival >= 0.25) {
      this.lastArrival = now;
      const arrived = arrivedAt(game, this.deps.pins, nav.x, nav.z);
      if (arrived) this.deps.say('info', arrived);
    }
    const showGuides = nav.street && !!hud && !hud.travel;
    this.compass.setVisible(showGuides);
    if (showGuides) this.compass.update(nav);
    this.el.classList.toggle('mu-compact', this.deps.host.settings().compactHud === true);
    // HUD size (Settings → Interface): the corner plates, the bars and the fight cards zoom by --hud-s (style/hud.css)
    const hs = String(Math.max(0.6, Math.min(1.2, this.deps.host.settings().hudScale ?? 0.78)));
    if (hs !== this.hudS) { this.hudS = hs; this.el.style.setProperty('--hud-s', hs); }
    const showMap = nav.street && !!hud && this.deps.host.settings().cornerMap === true;
    this.minimap.setVisible(showMap);
    if (showMap) this.minimap.update(now);
    this.tracker.update(now);
    this.whatNow.update(now);
    const scale = this.deps.scale() || 1;
    if (showGuides) this.edge.update(nav, this.deps.host, scale);
    this.edge.el.classList.toggle('mu-hide', !showGuides);
    this.dest.update(game, this.deps.host, scale);
    const hov = game.player.hover?.() ?? null;
    const wants = hov && hov.target.kind === 'person' ? this.nav.quest.rowFor(hov.target.id) : undefined;
    this.hoverCard.update(hov, now, hov ? hov.x / scale : 0, hov ? hov.y / scale : 0, window.innerWidth / scale, window.innerHeight / scale, wants ? { kind: wants.kind, text: wants.text } : null);
    this.el.classList.toggle('with-banner', this.banner.isOn(now));
    this.banner.update(now);
  }

  /** The window or the interface scale changed. */
  resized(): void { this.compass.resize(); }

  /** Shows the settlement banner for where the body stands (tools and tests). */
  announce(): void { this.lastSettlementId = -2; this.lastBannerId = -1; this.suppressBanner = false; this.lastSlow = -10; }

  private updateClock(clock: ReturnType<GameServices['sim']['view']['clock']>, _now: number): void {
    const minute = minuteOfDay(clock.dayFraction);
    if (minute !== this.lastMinute) {
      this.lastMinute = minute;
      this.setTime(clockText(clock.dayFraction));
      this.setPart(dayPartLabel(dayPart(clock.absDay)));
      this.dial.set(clock.season, clock.dayFraction);
    }
    this.setDate(`${SEASON_NAMES[clock.season]} ${clock.dayOfSeason}, Year ${clock.year}`);
    const skipping = clock.skipping ?? '';
    const speedKey = `${clock.paused ? 'p' : clock.speed}|${clock.calendarRate < 1 ? 'a' : ''}|${skipping}`;
    if (speedKey !== this.lastSpeedKey) {
      this.lastSpeedKey = speedKey;
      const effective = clock.paused ? 0 : clock.speed;
      this.speedBtns.forEach((b, i) => b.classList.toggle('on', effective === SPEEDS[i] && !skipping));
      this.speedTag.textContent = !clock.paused && !skipping && clock.speed > 1 ? `${clock.speed}×` : '';
      this.pauseBtn.classList.toggle('on', clock.paused);
      this.badgesEl.replaceChildren();
      if (clock.paused) this.badgesEl.append(chip('Paused', 'lapis', 'pause'));
      if (clock.calendarRate < 1) this.badgesEl.append(chip('Action time', 'vermilion', 'hourglass', 'The calendar crawls while you fight, talk or trade.'));
      if (skipping) this.badgesEl.append(chip(skipping === 'sleep' ? 'Sleeping' : 'Waiting', 'gold', skipping === 'sleep' ? 'moon_z' : 'hourglass'));
    }
  }

  private updatePlayer(hud: ReturnType<GameServices['player']['hud']>): void {
    this.plate.classList.toggle('mu-hide', !hud);
    if (!hud) return;
    const me = this.deps.game()?.sim.state.persons.get(hud.personId);
    this.setName(me ? styledName(me) : hud.name);
    if (hud.money !== this.lastMoney) { this.lastMoney = hud.money; this.setMoney(formatMoney(hud.money)); }
    if (hud.hp !== this.lastHp || hud.maxHp !== this.lastHpMax) {
      if (this.lastHp >= 0 && hud.maxHp === this.lastHpMax && hud.hp - this.lastHp >= 2) this.gained(this.hpBar.el.parentElement!, Math.round(hud.hp - this.lastHp));
      this.lastHp = hud.hp; this.lastHpMax = hud.maxHp;
      this.hpBar.set(hud.hp, hud.maxHp);
      this.setHpNum(`${Math.ceil(hud.hp)}/${Math.round(hud.maxHp)}`);
      const lvl = healthLevel(hud.hp, hud.maxHp);
      this.plate.classList.toggle('hurt', lvl !== 'ok');
      this.plate.classList.toggle('critical', lvl === 'critical');
    }
    if (hud.stamina !== this.lastSt || hud.maxStamina !== this.lastStMax) {
      this.lastSt = hud.stamina; this.lastStMax = hud.maxStamina;
      this.stBar.set(hud.stamina, hud.maxStamina);
      this.setStNum(`${Math.ceil(hud.stamina)}`);
    }
    const food = Math.round(hud.hunger * 100);
    if (food !== this.lastFood) {
      if (this.lastFood >= 0 && food > this.lastFood) this.gained(this.foodRow, food - this.lastFood);
      this.lastFood = food;
      this.foodBar.set(food, 100);
      this.foodNum.textContent = `${food}`;
      this.foodRow.classList.toggle('low', food < 50);
      this.foodRow.classList.toggle('faint', food < 38);
    }
    const drink = Math.round((hud.thirst ?? 1) * 100);
    if (drink !== this.lastDrink) {
      if (this.lastDrink >= 0 && drink > this.lastDrink) this.gained(this.drinkRow, drink - this.lastDrink);
      this.lastDrink = drink;
      this.drinkBar.set(drink, 100);
      this.drinkNum.textContent = `${drink}`;
      this.drinkRow.classList.toggle('low', drink < 50);
      this.drinkRow.classList.toggle('faint', drink < 38);
    }
    const felt = hud.capacity > 0 && hud.carried > hud.capacity * LOAD_FELT && !hud.mounted;
    const pack = felt ? `${Math.round(hud.carried)} of ${Math.round(hud.capacity)} kg` : '';
    if (pack !== this.lastPack) {
      this.lastPack = pack;
      this.packNum.textContent = pack;
      this.packChip.classList.toggle('mu-hide', !felt);
      this.packChip.classList.toggle('much', hud.carried > hud.capacity * 0.7);
    }
    const views = needViews(hud, this.needScratch);
    let sig = '';
    for (const v of views) sig += `${v.level[0]}${Math.round(v.value * 20)}`;
    if (sig !== this.lastNeedSig) {
      this.lastNeedSig = sig;
      for (const v of views) {
        const el = this.needEls.get(v.id);
        if (!el) continue;
        el.className = `mu-need ${v.level}`;
        el.style.setProperty('--v', `${Math.round(v.value * 100)}%`);
        this.setNeedTip.get(v.id)?.(`${v.hint} (${pct(v.value)})`);
      }
    }
  }

  /** A bar that has gone up at once (a meal, a bandage) says by how much. */
  private gained(row: HTMLElement, by: number): void {
    row.querySelector('.mu-gain')?.remove();
    const n = h('b.mu-gain', null, `+${by}`);
    row.append(n);
    row.classList.remove('gained');
    void row.offsetWidth;
    row.classList.add('gained');
    window.setTimeout(() => { n.remove(); row.classList.remove('gained'); }, 1900);
  }

  /** The swing into the saddle: shown while it is played, the needle where the swing is. */
  private updateMountTry(hud: ReturnType<GameServices['player']['hud']>): void {
    const m = hud?.mountTry ?? null;
    if (!m) { if (this.mountShown) { this.mountShown = false; this.mountEl.classList.remove('on'); } return; }
    if (!this.mountShown) {
      this.mountShown = true;
      this.mountEl.classList.add('on');
      this.mountGold.style.left = `${(m.lo * 100).toFixed(1)}%`;
      this.mountGold.style.width = `${((m.hi - m.lo) * 100).toFixed(1)}%`;
    }
    this.mountNeedle.style.left = `${(m.p * 100).toFixed(1)}%`;
    this.mountEl.classList.toggle('in', m.p >= m.lo && m.p <= m.hi);
  }

  /** The reticle, the hit flash, "you are down", the blood row and the stance chip. */
  /** The breath held under water, under the compass: there while it is less than full. */
  private updateBreath(hud: ReturnType<GameServices['player']['hud']>): void {
    const v = hud?.breath;
    const on = v !== undefined && v < 0.995;
    if (on !== this.breathOn) { this.breathOn = on; this.breathEl.classList.toggle('on', on); }
    if (!on || v === undefined) return;
    this.breathFill.style.width = `${Math.round(v * 1000) / 10}%`;
    this.breathEl.classList.toggle('low', v < 0.3);
  }
  private breathOn = false;
  private readonly breathFill = h('i');
  private readonly breathEl = h('div.mu-breath', { role: 'meter', 'aria-label': 'Breath' }, icon('drop', 14), h('span.mu-breath-bar', null, this.breathFill));

  private updateCombat(game: GameServices, hud: ReturnType<GameServices['player']['hud']>): void {
    const c = hud?.combat;
    const state = c?.state ?? 'ready';
    // reticle: with a bow in hand and the weapon out
    const showReticle = !!c && c.ranged && (c.engaged || state === 'draw' || state === 'aim' || state === 'shoot' || state === 'reload');
    this.reticle.classList.toggle('mu-hide', !showReticle);
    if (showReticle) this.reticle.className = `mu-reticle ${state}`;
    // a blow taken: a red flash that fades
    if (c && c.hitSeq !== this.lastHitSeq) {
      if (this.lastHitSeq >= 0) { this.hitFlash.classList.remove('on'); void this.hitFlash.offsetWidth; this.hitFlash.classList.add('on'); }
      this.lastHitSeq = c.hitSeq;
    }
    const down = state === 'down';
    this.downEl.classList.toggle('on', down);
    // blood and wounds
    const cb = game.sim.services.combat;
    const pid = game.sim.state.run.playerId;
    const blood = cb?.blood?.(pid) ?? 1;
    const wounds = cb?.wounds(pid) ?? [];
    let bleeding = 0;
    for (const w of wounds) if (w.bleeding) bleeding++;
    // the wound mark: gold while the wounds mend, red and throbbing while one bleeds; it opens the Wounds page of the character sheet
    const woundKey = `${wounds.length}|${bleeding}`;
    if (woundKey !== this.lastWoundKey) {
      this.lastWoundKey = woundKey;
      this.woundMark.classList.toggle('mu-hide', wounds.length === 0);
      this.woundMark.classList.toggle('bleeding', bleeding > 0);
      this.woundMark.replaceChildren(icon('heart', 14), h('span', null, bleeding > 0 ? `${bleeding} bleeding` : wounds.length === 1 ? '1 wound' : `${wounds.length} wounds`));
      this.woundMark.setAttribute('data-tip', bleeding > 0 ? 'You are bleeding: open the Wounds page and bind them (Tab)' : 'Your wounds (Tab, then Wounds)');
    }
    const showBlood = blood < 0.995 || bleeding > 0;
    this.bloodRow.classList.toggle('mu-hide', !showBlood);
    this.plate.classList.toggle('bleeding', bleeding > 0);
    if (showBlood) { this.bloodBar.set(blood); this.bloodNum.textContent = `${Math.round(blood * 100)}`; }
    if (down) this.downText.textContent = game.sim.services.hero?.stoodOver?.() ? 'You are struck down. Your men are fighting on over you.' : bleeding > 0 || blood < 0.5 ? 'You are bleeding. You cannot act until you are on your feet again.' : 'Knocked flat. Catch your breath; you will be up in a moment.';
    // out of breath
    this.stRow.classList.toggle('winded', !!hud?.exhausted);
  }

  private updatePrompt(hud: ReturnType<GameServices['player']['hud']>): void {
    // (not while a job is in hand: its bar says what he is at)
    const p = hud && hud.combat?.state !== 'down' && !(hud.action && hud.prompt?.label === hud.action.label) ? promptView(hud.prompt) : null;
    if (!p) {
      if (this.promptShown) { this.promptShown = false; this.promptEl.classList.add('mu-hide'); }
      return;
    }
    if (!this.promptShown) { this.promptShown = true; this.promptEl.classList.remove('mu-hide'); }
    this.setPromptKey(p.key);
    this.setPromptLabel(p.label);
    this.setPromptTarget(p.target);
    this.setPromptReason(p.reason);
    this.promptReason.classList.toggle('mu-hide', !p.reason);
    this.promptDisabled(!p.enabled);
  }

  private updateAction(game: GameServices, hud: ReturnType<GameServices['player']['hud']>): void {
    const pid = game.sim.state.run.playerId;
    // one action is one job (docs/WORK.md): the bar shows the whole job — its label, the bout it is on, the time left for
    // all of it at the current speed — and fills over the whole job
    const job = hud?.action ? game.sim.actions.job(pid) : null;
    const a = job ? jobBarView(job, game.sim.clock.speed) : hud?.action ? { ...actionView(hud.action), bout: '', open: false, bouts: 1 } : null;
    this.actionEl.classList.toggle('mu-hide', !a);
    if (!a) { this.stepsKey = ''; return; }
    this.setActionLabel(a.label);
    this.setActionSecs(a.open ? `${secondsText(a.secondsLeft)} this bout` : secondsText(a.secondsLeft));
    this.setActionBout(a.bout);
    this.actionBar.set(a.progress);
    // hands-on work: the bout is a few steps ("Heat the bar", "Draw it out", "Quench"), shares of its seconds
    const act = game.sim.actions.active(pid);
    const steps = act && act.option.steps && act.option.steps.length > 0 ? act.option.steps : null;
    const sv = steps && act ? stepAt(steps, act.progress) : null;
    const key = `${steps && act ? `${act.option.provider}/${act.option.id}|${steps.length}` : ''}|${a.bouts}`;
    if (key !== this.stepsKey) {
      this.stepsKey = key;
      this.stepIndex = -1;
      for (const t of this.actionBar.el.querySelectorAll('b.mu-step-tick')) t.remove();
      this.actionStepPips.replaceChildren();
      // the bar is the whole job: a tick between bouts; a one-bout job ticks between its steps
      if (a.bouts > 1) for (let i = 1; i < a.bouts; i++) this.actionBar.el.appendChild(h('b.mu-step-tick', { style: { left: `${((i / a.bouts) * 100).toFixed(1)}%` } }));
      if (steps) {
        const ends = stepEnds(steps);
        steps.forEach((st, i) => {
          this.actionStepPips.appendChild(h('i', { tip: st.label }));
          if (i < steps.length - 1 && a.bouts === 1) this.actionBar.el.appendChild(h('b.mu-step-tick', { style: { left: `${(ends[i] * 100).toFixed(1)}%` } }));
        });
      }
    }
    this.actionStep.classList.toggle('mu-hide', !sv);
    if (sv) {
      this.setStepLabel(sv.label);
      if (sv.index !== this.stepIndex) {
        this.stepIndex = sv.index;
        const pips = this.actionStepPips.children;
        for (let i = 0; i < pips.length; i++) pips[i].className = i < sv.index ? 'done' : i === sv.index ? 'now' : '';
        this.actionStepLabel.classList.remove('flip');
        void this.actionStepLabel.offsetWidth;
        this.actionStepLabel.classList.add('flip');
      }
    }
  }

  private updateTravel(hud: ReturnType<GameServices['player']['hud']>): void {
    const t = hud?.travel ?? null;
    this.travelEl.classList.toggle('mu-hide', !t);
    if (!t) { this.lastTravelPhase = ''; return; }
    const v = travelView(t, this.deps.placeName);
    this.setTravelTitle(v.title);
    this.setTravelRemaining(v.remaining);
    this.setTravelPct(pct(v.progress));
    this.travelBar.set(v.progress);
    this.travelEl.classList.toggle('encounter', v.phase === 'encounter');
    if (v.phase !== this.lastTravelPhase) {
      const entering = v.phase === 'encounter';
      this.lastTravelPhase = v.phase;
      if (entering) this.deps.onEncounter?.();
      this.travelBtns.replaceChildren();
      if (v.phase === 'encounter') {
        this.travelEncounter.classList.remove('mu-hide');
        this.travelBtns.append(
          button('Journey options', { size: 'small', variant: 'primary', icon: 'signpost', onClick: () => this.deps.open({ panel: 'encounter' }) }),
        );
      } else {
        this.travelEncounter.classList.add('mu-hide');
        this.travelBtns.append(
          button('Cancel journey', { size: 'small', variant: 'danger', icon: 'cross', onClick: () => this.deps.game()?.player.cancelTravel() }),
          button('Map', { size: 'small', icon: 'map', onClick: () => this.deps.open({ panel: 'map' }) }),
        );
      }
    }
    if (v.encounter) this.travelEncounter.textContent = `${v.hostile ? 'Hostile: ' : ''}${v.encounter}`;
  }

  private updateOverlays(clock: ReturnType<GameServices['sim']['view']['clock']>, hud: ReturnType<GameServices['player']['hud']>): void {
    this.dangerOn(!!hud?.danger);
    this.dangerChip.classList.toggle('mu-hide', !hud?.danger);
    const skipping = clock.skipping ?? null;
    this.sleepOn(!!skipping);
    this.sleepEl.classList.toggle('sleep', skipping === 'sleep');
    if (skipping) {
      this.setSleepTitle(this.skipLabel || (skipping === 'sleep' ? 'Sleeping…' : 'Waiting…'));
      this.setSleepTime(`${SEASON_NAMES[clock.season]} ${clock.dayOfSeason} · ${clockText(clock.dayFraction)}`);
    }
  }

  setSkipLabel(label: string): void { this.skipLabel = label; }

  private updateFeed(now: number): void {
    this.deps.feed.prune(now);
    this.deps.toasts.update(now);
    const lines = this.deps.feed.list();
    let sig = '';
    for (const l of lines) sig += `${l.id}.${l.count};`;
    if (sig !== this.lastFeedSig) {
      this.lastFeedSig = sig;
      const live = new Set<number>();
      for (const l of lines) {
        live.add(l.id);
        let rec = this.feedLines.get(l.id);
        if (!rec) {
          rec = this.makeFeedLine(l);
          this.feedLines.set(l.id, rec);
          this.feedList.appendChild(rec.el);
        }
        if (rec.shown !== l.count) {
          rec.shown = l.count;
          rec.count.textContent = l.count > 1 ? `×${l.count}` : '';
          rec.el.classList.remove('bump');
          void rec.el.offsetWidth;
          rec.el.classList.add('bump');
        }
      }
      for (const [id, rec] of this.feedLines) if (!live.has(id)) { rec.el.remove(); this.feedLines.delete(id); }
      this.paintFeedFold();
    }
    for (const l of lines) {
      const rec = this.feedLines.get(l.id);
      if (!rec) continue;
      const op = this.deps.feed.opacity(l, now);
      const css = op >= 1 ? '' : String(Math.round(op * 20) / 20);
      if (rec.el.style.opacity !== css) rec.el.style.opacity = css;
    }
  }

  /** Folded: the lines are hidden and the bar says how many are waiting; open: the bar offers to fold them. */
  private paintFeedFold(): void {
    const folded = isCollapsed('feed');
    const n = this.deps.feed.list().length;
    this.feedList.classList.toggle('mu-hide', folded);
    this.feedEl.classList.toggle('folded', folded);
    this.feedBar.classList.toggle('mu-hide', n === 0 && !folded);
    this.feedCount.textContent = folded ? (n ? `${n} ${n === 1 ? 'message' : 'messages'}` : 'Messages') : 'Fold messages';
  }

  private makeFeedLine(l: FeedLine): { el: HTMLElement; count: HTMLElement; shown: number } {
    const count = h('span.mu-feed-count');
    const el = h('div.mu-feed-line', { class: l.kind }, l.icon ? h('span.mu-feed-ico', null, icon(l.icon, 14)) : null, h('span.mu-feed-text', null, l.text), count);
    return { el, count, shown: 0 };
  }

  private updateSlow(game: GameServices): void {
    const sim = game.sim;
    const id = sim.state.run.playerId;
    const p = sim.state.persons.get(id);
    if (p) {
      const meta = `Age ${Math.floor((sim.absDay - p.birthDay) / 16)} · ${roleAndRank(roleLabel(p.career, p.careerStage, p.sex), RANK_NAMES[p.rankTier])}`;
      this.setMeta(meta);
    }
    // location and market day
    let placeKey = '';
    let marketId: number | null = null;
    const body = game.player.body();
    const pos = body ?? (p ? sim.world.settlements.find((s) => s.id === p.settlement) ?? null : null);
    if (pos) {
      const s = sim.world.settlementAt(pos.x, pos.z);
      const near = s ?? sim.world.nearestSettlement(pos.x, pos.z);
      const kingdom = sim.world.kingdomAt(pos.x, pos.z);
      if (s?.market) marketId = s.id;
      // a hero's eye: the level of the place's men, or of the land he stands on, against his own (docs/HERO.md §Levels by place)
      const he = isHeroRun(sim) ? sim.services.hero : undefined;
      const lvl = he ? (s ? he.placeLevel?.(s.id) : he.landLevel?.(pos.x, pos.z)) ?? 0 : 0;
      const mine = he?.save()?.level ?? 0;
      const over = lvl - mine >= 5 ? 'beyond' : lvl - mine >= 2 ? 'hard' : '';
      const craft = s && he ? craftOf(sim.world, s.id) : null;
      placeKey = `${s ? '' : 'near '}${near.name}|${kingdom?.name ?? ''}|${lvl}${over}`;
      if (placeKey !== this.lastPlace) {
        this.lastPlace = placeKey;
        replace(this.placeEl,icon('pin', 14), h('span.mu-hud-placename', null, `${s ? '' : 'Near '}${near.name}`), s?.setting ? h('span.mu-dim', null, `, ${GROUND[s.setting]}`) : '', kingdom ? h('span.mu-dim', null, ` · ${kingdom.name}`) : '',
          lvl > 0 ? h('span.mu-hud-lvl', { class: over, tip: `${s ? `The soldiers of ${s.name} are about level ${lvl}` : `The beasts and outlaws of this country are about level ${lvl}`}; you are level ${mine}.${craft ? ` ${craftLine(craft)}.` : ''}` }, `level ${lvl}`) : '');
      }
    }
    const flags = dayFlags(sim.absDay, marketId);
    const placeWord = marketId !== null ? this.deps.placeName(marketId) : '';
    const fkey = `${flags.holy}${flags.market}${flags.dayOfWeek}|${placeWord}`;
    if (fkey !== this.lastFlagsKey) {
      this.lastFlagsKey = fkey;
      replace(this.flagsEl,
        h('span.mu-hud-dow', null, `Day ${flags.dayOfWeek} of 4`),
        flags.holy ? chip('Holy day', 'gold', 'cross_holy', 'A holy day: church, then games and archery practice at the butts.') : null,
        flags.market ? chip('Market day', 'lapis', 'market', 'The stalls are full today.') : null,
      );
      // what kind of day it is, in words (CLARITY §3: the clock explains the day)
      const type = flags.holy
        ? 'Holy day: everyone goes to Mass in the morning; afterwards men and youths practise at the butts.'
        : flags.market
          ? `Market day${placeWord ? ` at ${placeWord}` : ''}: the stalls are open, a good day to buy and sell.`
          : `A working day. The holy day ${flags.daysToHoly === 1 ? 'is tomorrow' : `is in ${flags.daysToHoly} days`}.`;
      this.dayTypeEl.textContent = type;
    }
    // announce a settlement when you walk into it
    const nav = this.nav;
    if (nav.settlementId !== this.lastSettlementId) {
      const prev = this.lastSettlementId;
      this.lastSettlementId = nav.settlementId;
      if (nav.settlementId >= 0 && !(this.suppressBanner && prev === -2) && !(nav.settlementId === this.lastBannerId && this.clockNow - this.lastBannerAt < 120)) {
        this.lastBannerId = nav.settlementId;
        this.lastBannerAt = this.clockNow;
        const c = settlementCard(sim, nav.settlementId);
        const lord = c && c.lord ? sim.state.persons.get(c.lord) : undefined;
        const lies = sim.world.settlements[nav.settlementId]?.setting;
        if (c) this.banner.show({ name: c.name, kind: lies ? `${c.kind} ${LIES[lies]}` : c.kind, county: c.county, kingdom: c.kingdom, lord: lord ? fullName(lord) : '', settlement: nav.settlementId }, this.clockNow);
      }
      this.suppressBanner = false;
    }
    // perk badge
    const perks = game.economy.perkChoices(id).length;
    if (perks !== this.lastPerkCount) {
      this.lastPerkCount = perks;
      this.perkBadge.classList.toggle('mu-hide', perks === 0);
      this.perkBadge.setAttribute('data-tip', perks > 1 ? `${perks} perks waiting` : 'A perk is waiting: choose one of two');
    }
    this.updateDock(game);
    this.updateLetter(game);
  }

  /** A bird has brought a letter: "+ letter" in the corner by the U key for a while; read, it goes at once. */
  private updateLetter(game: GameServices): void {
    const p = isHeroRun(game.sim) ? game.sim.services.hero?.post?.view() : undefined;
    const top = p?.letters.reduce((m, l) => Math.max(m, l.id), 0) ?? 0, now = performance.now() / 1000;
    if (p && this.lastLetter >= 0 && top > this.lastLetter) {
      this.letterUntil = now + 9;
      const kind = p.letters.find((l) => l.id === top)?.kind;
      this.letterEl.classList.toggle('bad', kind === 'danger' || kind === 'price');
    }
    this.lastLetter = p ? top : -1;
    this.letterEl.classList.toggle('on', now < this.letterUntil && !!p?.unread);
  }

}


function dockIcon(d: DockEntry): IconName {
  switch (d.id) {
    case 'journal': return 'compass';
    case 'character': return 'user';
    case 'inventory': return 'bag';
    case 'family': return 'tree';
    case 'ledger': return 'ledger';
    case 'map': return 'map';
    case 'chronicle': return 'scroll';
    case 'rest': return 'bed';
    case 'goto': return 'boot'; // H1: the dock's "Go to…"
    case 'requests': return 'quill';
    case 'builder': return 'hammer';
    case 'hero': return 'swords';
    case 'ruler': return 'castle'; // the crown is the realm and politics page's
    case 'techs': return 'book';
    case 'politics': return 'crown';
    case 'army': return 'swords';
    case 'people': return 'users';
    default: return 'dot';
  }
}
