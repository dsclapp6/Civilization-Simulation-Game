// The UI controller: screens (menu / loading / game), the panel stack, hotkeys, the HUD and the wiring
// from simulation events to the feed, toasts and the death / game-over screens.
import { KEYMAP } from '../../player/types';
import { canon } from '../../player/keybinds';
import type { Difficulty } from '../../core/domain';
import type { UiRequest } from '../../sim/actions';
import { familyOf } from '../../sim/kin';
import { levelProfile, type StatUpgrades } from '../../sim/legacy';
import type { SimEvents } from '../../sim/events';
import { fullName, type ChronicleEntry, type PersonId } from '../../sim/state';
import { settlementName } from '../../sim/api';
import type { Command, CommandResult } from '../../sim/sim';
import { h, isTypingTarget } from '../core/dom';
import {
  Feed, feedForChronicle, feedForNotify, feedForOpinion, feedForSkip, feedForTrade, feedForTravel, gainChip, toastForPoints,
  toastForRank, toastForSkillLevel, type FeedKind, type ToastInput,
} from '../core/feed';
import { goodIcon } from '../core/iconMap';
import { keyIntent, type KeyIntent, type PanelKey } from '../core/keys';
import { goldDefs } from '../core/ornament';
import { PauseController } from '../core/pause';
import { effectiveScale, scaleRoot } from '../core/scale';
import { panelForKey, type PanelRequest } from '../core/requests';
import { PanelStack } from '../core/stack';
import { PinStore } from '../core/pins';
import {
  noticeForBattle, noticeForCall, noticeForHappening, noticeForRaid, noticeForRequest, noticeForSiege, noticeForWar, type NoticeCtx,
} from '../core/notices';
import { hasModule, isHeroRun } from '../core/modules';
import { styledName } from '../core/titles';
import { classifyAccolade, isKnighting, type AccoladeData } from '../core/accolade';
import { Hud } from '../hud/hud';
import { runHotkeys, type HudPartCtx } from '../core/extHud';
import { liveAsProvider } from '../core/liveAsAction';
import { nextOfYourPeople, whoNowCard, type LiveAsReason } from '../core/liveAsModel';
import { LifeSwitcher } from '../core/lifeSwitch';
import { Toasts } from '../hud/toasts';
import { Guide } from '../hud/guide';
import { Crosshair } from '../hud/crosshair';
import { createPanel } from '../panels/registry';
import { LoadingLayer } from '../screens/loading';
import { MenuLayer, type MenuView } from '../screens/menu';
import type { GameServices, GameUIExt, UiHost, UiScreen } from '../types';
import type { ConfirmOptions, PanelCtx, PanelRecord, UiHooks, UiPanel } from './panel';
import { Tooltips } from './tooltips';
import { SoundDirector } from '../audio/director';

interface Bound { game: GameServices; offs: Array<() => void>; pause: PauseController }

const ESCAPE_DEBOUNCE_MS = 80;

/** A UI bug must never break the simulation: handlers that run inside `sim.events.emit` swallow and log their errors. */
function safe<T>(label: string, fn: (e: T) => void): (e: T) => void {
  return (e) => {
    try { fn(e); } catch (err) { console.error(`UI handler failed (${label})`, err); }
  };
}

/** The page keys a hero run keeps beside U (the one book of the hero: story, tasks, gear, skills). Tab is the quick menu's, C the command's. */
/** Are there hosts he may send (sim/hero/marshal.ts)? Then C is the war map. */
const commandOpen = (sim: GameServices['sim']): boolean => !!(sim.services.hero as { command?: { open(): boolean } } | undefined)?.command?.open();
const HERO_KEYS: ReadonlySet<PanelKey> = new Set<PanelKey>(['map', 'rest', 'help']);

export class UiApp implements GameUIExt {
  private readonly root = h('div.mu-root');
  private readonly panelLayer = h('div.mu-layer.mu-panels');
  private readonly hudLayer = h('div.mu-layer');
  private readonly tipLayer = h('div.mu-layer');
  private readonly feed = new Feed(6);
  private readonly toasts: Toasts;
  private readonly guide: Guide;
  private readonly hud: Hud;
  private readonly crosshair: Crosshair;
  /** What module hotkeys get (src/ui/core/extHud.ts). */
  private readonly extCtx: HudPartCtx;
  private readonly menu: MenuLayer;
  private readonly loading = new LoadingLayer();
  private readonly tooltips: Tooltips;
  private readonly stack: PanelStack<UiPanel>;
  private readonly records = new Map<UiPanel, PanelRecord>();
  private readonly offs: Array<() => void> = [];
  private readonly pins = new PinStore();
  private readonly sound: SoundDirector;
  /** After the birth reveal of a new run comes the intro card (CLARITY §6). */
  private introPending = false;
  /** A day summary is waiting for the player to wake up. */
  private summaryDay: number | null = null;

  private readonly hooks: UiHooks = {
    quitToMenu: () => { void this.leaveToMenu(); },
    newRun: () => { void this.leaveToMenu('difficulty'); },
    showBirth: () => this.openPanel({ panel: 'birth' }),
    pendingGameOver: () => this.pendingGameOver,
  };
  private pendingGameOver: SimEvents['gameOver'] | null = null;
  private screen: UiScreen = 'menu';
  private bound: Bound | null = null;
  private clock = 0;
  private scale = 1;
  private pendingBirth = false;
  /** A run that began as a lord: the seat of government opens once the reveal, the intro and the tour are done. */
  private seatPending = false;
  private afterMenu: MenuView | null = null;
  private lastEscapeAt = -1000;
  private lastChronicle: ChronicleEntry | null = null;
  private chronicleTimer = 0;
  private lastEncounterKey = '';
  private lastMenuPause: boolean | null = null;
  /** Taking up another life (CIV §2): the glide or fade, its clock and the veil over the screen. */
  private readonly lives: LifeSwitcher;
  private readonly veil = h('div.mu-veil');
  private veilOpacity = 0;
  /** Knighthoods the simulation announced (`careerChanged`): the chronicle line that says how comes a moment later, so they wait a frame. */
  private knights: Array<{ person: PersonId; from: string; at: number }> = [];

  constructor(private readonly parent: HTMLElement, private readonly host: UiHost) {
    this.lives = new LifeSwitcher({ game: () => this.bound?.game ?? null, host, say: (kind, text) => this.say(kind, text) });
    this.toasts = new Toasts((req) => this.openPanel(req));
    this.guide = new Guide({
      game: () => this.bound?.game ?? null,
      open: (req) => this.openPanel(req),
      enabled: () => this.host.settings().hints !== false,
      disable: () => { this.host.setSettings({ hints: false }); this.say('info', 'Hints are off. You can turn them on again in the settings.'); },
      suppressed: () => this.stack.all().length > 0,
    });
    this.crosshair = new Crosshair(host);
    this.hud = new Hud({
      game: () => this.bound?.game ?? null,
      host,
      feed: this.feed,
      toasts: this.toasts,
      guide: this.guide,
      open: (req) => this.toggleOrOpen(req),
      isOpen: (id) => this.stack.has(id),
      say: (kind, text) => this.say(kind, text),
      placeName: (id) => this.placeName(id),
      onEncounter: () => this.onEncounter(),
      pins: this.pins,
      scale: () => this.scale,
      nameOf: (id) => this.nameOf(id),
    });
    this.extCtx = {
      game: () => this.bound?.game ?? null, host, open: (req) => this.toggleOrOpen(req), isOpen: (id) => this.stack.has(id),
      say: (kind, text) => this.say(kind, text), scale: () => this.scale,
    };
    this.menu = new MenuLayer({
      host,
      startRun: (opts) => this.startRun(opts),
      continueRun: () => { void this.continueRun(); },
      loadGame: (id, start) => { void this.host.loadGame?.(id, start).catch((err) => console.error(err)); },
      onSettingsChanged: () => this.onSettingsChanged(),
    });
    this.stack = new PanelStack<UiPanel>({
      onShow: (p) => this.onPanelShown(p),
      onHide: (p) => this.onPanelHidden(p),
      onChange: () => { this.syncPause(); this.syncHudDim(); },
    });
    this.hudLayer.append(this.hud.el, this.crosshair.el);
    this.hud.setVisible(false);
    // #ui > * is pointer-events:auto in base.css; the root must let clicks through to the 3D canvas (map picking, mouse look)
    this.root.style.pointerEvents = 'none';
    this.root.append(goldDefs(), this.menu.el, this.loading.el, this.hudLayer, this.panelLayer, this.tipLayer, this.veil);
    parent.appendChild(this.root);
    this.tooltips = new Tooltips(this.root, this.tipLayer);
    this.sound = new SoundDirector(host, this.root);

    const onKey = (e: KeyboardEvent): void => this.onKeyDown(e);
    window.addEventListener('keydown', onKey, true);
    this.offs.push(() => window.removeEventListener('keydown', onKey, true));
    const onKeyUp = (e: KeyboardEvent): void => {
      if ((canon(e.code) === 'KeyJ' || canon(e.code) === 'KeyK') && this.hud.mini.active && this.hud.mini.release(canon(e.code) === 'KeyJ' ? 'J' : 'K')) e.preventDefault();
    };
    window.addEventListener('keyup', onKeyUp, true);
    this.offs.push(() => window.removeEventListener('keyup', onKeyUp, true));
    // the mouse plays the bouts of work as J and K do (the left button the stroke, the right the other hand), while it is looking
    const mini = (e: MouseEvent, down: boolean): void => {
      const key = e.button === 0 ? 'J' : e.button === 2 ? 'K' : null;
      if (!key || !this.hud.mini.active || !document.pointerLockElement || this.stack.top() || this.bound?.game.player.drawn?.()) return;
      if (down ? this.hud.mini.press(key) : this.hud.mini.release(key)) { e.preventDefault(); if (down) e.stopPropagation(); }
    };
    const miniDown = (e: MouseEvent): void => mini(e, true), miniUp = (e: MouseEvent): void => mini(e, false);
    window.addEventListener('mousedown', miniDown, true);
    window.addEventListener('mouseup', miniUp, true);
    this.offs.push(() => { window.removeEventListener('mousedown', miniDown, true); window.removeEventListener('mouseup', miniUp, true); });
    const onResize = (): void => this.applySettings();
    window.addEventListener('resize', onResize);
    this.offs.push(() => window.removeEventListener('resize', onResize));
    this.applySettings();
    this.menu.open('main');
    this.root.classList.toggle('mu-still', new URLSearchParams(location.search).has('still'));
  }

  // ---------------------------------------------------------------------------------- GameUI

  update(dt: number): void {
    this.clock += Math.min(dt, 0.25);
    if (this.effectiveScale() !== this.scale) this.applySettings();
    if (this.screen === 'loading') this.loading.tick(dt);
    if (this.screen !== 'game') return;
    if (!this.bound) {
      const g = this.host.game();
      if (!g) return;
      this.bind(g);
      this.afterEnterGame();
    } else {
      const g = this.host.game();
      if (g && g.sim !== this.bound.game.sim) this.bind(g);
      else if (!g) return;
    }
    const sim = this.bound!.game.sim;
    this.stepLives(dt);
    this.flushKnights();
    if (sim.state.run.phase === 'alive') this.guardedHud();
    try { this.sound.update(this.clock); } catch (err) { console.error('sound failed', err); }
    for (const p of [...this.stack.all()]) {
      try { p.tick?.(this.clock); } catch (err) {
        console.error(`panel "${p.id}" failed while updating; closing it`, err);
        this.stack.close(p.id);
      }
    }
    this.chronicleTimer += dt;
    if (this.chronicleTimer > 0.6) {
      this.chronicleTimer = 0;
      try { this.pollChronicle(); } catch (err) { console.error('chronicle poll failed', err); }
    }
    this.syncMenuPauseSetting();
  }

  private hudFailures = 0;

  /** The HUD repaints every frame: if something in the game data trips it, log a few times and keep the game running. */
  private guardedHud(): void {
    try {
      this.hud.update(this.clock);
      this.crosshair.update(this.bound?.game ?? null, this.stack.all().length === 0);
    } catch (err) {
      if (this.hudFailures++ < 3) console.error('HUD update failed', err);
    }
  }

  capturesInput(): boolean {
    if (this.screen !== 'game') return true;
    if (this.stack.captures()) return true;
    const g = this.bound?.game;
    if (g && g.sim.view.clock().skipping) return true;
    return isTypingTarget(document.activeElement) && this.root.contains(document.activeElement);
  }

  setScreen(screen: UiScreen, info?: { progress?: number; label?: string }): void {
    const prev = this.screen;
    this.screen = screen;
    if (screen === 'menu') {
      this.unbind();
      this.loading.hide();
      this.hud.setVisible(false);
      this.crosshair.update(null, false);
      this.pendingBirth = false;
      this.pendingGameOver = null;
      this.menu.open(this.afterMenu ?? 'main');
      this.afterMenu = null;
    } else if (screen === 'loading') {
      this.menu.hide();
      this.hud.setVisible(false);
      this.loading.show(info);
    } else {
      this.menu.hide();
      this.loading.hide();
      const g = this.host.game();
      const fresh = !!g && this.bound?.game.sim !== g.sim;
      if (g && fresh) this.bind(g);
      if (g && (prev !== 'game' || this.pendingBirth || fresh)) this.afterEnterGame();
    }
  }

  open(req: UiRequest): void {
    // the military module opens its panel when the levy is called: as a notice it does not seize the screen mid-action
    if (req.panel === 'ext' && req.name === 'army' && this.screen === 'game' && this.bound && !this.stack.has('army')) {
      const call = (this.bound.game.sim.services.military as { service?: () => { call?: unknown } } | undefined)?.service?.().call;
      if (call && !this.stack.top()) { this.toasts.push(noticeForCall(), this.clock); return; }
    }
    this.openPanel(req);
  }

  onEscape(): boolean {
    return this.handleEscape();
  }

  dispose(): void {
    this.unbind();
    this.tooltips.dispose();
    this.sound.dispose();
    for (const off of this.offs) off();
    this.root.remove();
  }

  // ---------------------------------------------------------------------------------- GameUIExt

  openPanel(req: PanelRequest): void {
    if (this.screen !== 'game' || !this.bound) return;
    // a hero's journal is the tale he is in (the Hero page's Story)
    if (req.panel === 'inventory' && isHeroRun(this.bound.game.sim)) req = { panel: 'ext', name: 'hero', data: { tab: 'gear' } };
    if (req.panel === 'journal' && (!req.tab || req.tab === 'objectives') && isHeroRun(this.bound.game.sim)) req = { panel: 'ext', name: 'hero', data: { tab: 'story' } };
    // a scene that is up goes on by itself through all that waits
    if (req.panel === 'ext' && req.name === 'scene' && this.stack.has('scene')) return;
    const holder: { panel: UiPanel | null; cleanups: Array<() => void> } = { panel: null, cleanups: [] };
    const ctx = this.makeCtx(holder);
    let panel: UiPanel;
    try {
      panel = createPanel(ctx, req, this.hooks);
    } catch (err) {
      console.error('panel failed', req, err);
      this.say('warn', 'That page of the book will not open.');
      return;
    }
    holder.panel = panel;
    this.records.set(panel, { panel, cleanups: holder.cleanups });
    try {
      this.stack.open(panel);
    } catch (err) {
      console.error('panel failed to open', req, err);
      this.stack.close(panel.id);
      this.say('warn', 'That page of the book will not open.');
    }
  }

  /** Dev and screenshot hook: shows one hint of the first-minutes guide now. */
  showHint(id: string): boolean { return this.guide.force(id); }

  toggleWhatNow(): void { this.hud.whatNow.toggle(); }

  showBanner(): void { this.hud.announce(); }

  debugState(): NonNullable<ReturnType<NonNullable<GameUIExt['debugState']>>> {
    return {
      pin: this.pins.get(), whatNowOpen: this.hud.whatNow.isOpen(), tracker: this.hud.tracker.el.textContent ?? '',
      arrival: this.hud.arrival.current()?.name ?? null, switching: this.lives.fx.phase, veil: this.veilOpacity,
      cues: [...this.sound.cuesPlayed],
    };
  }

  closePanel(id: string): void { this.stack.close(id); }
  isOpen(id: string): boolean { return this.stack.has(id); }
  openPanels(): string[] { return this.stack.all().map((p) => p.id); }

  showMenu(view: MenuView): void {
    this.setScreen('menu');
    this.menu.go(view);
  }

  showBirth(): void { this.openPanel({ panel: 'birth' }); }

  // ---------------------------------------------------------------------------------- screens

  private afterEnterGame(): void {
    const g = this.bound?.game;
    if (!g) return;
    this.hud.reset();
    this.feed.clear();
    this.toasts.clear();
    this.lastEncounterKey = '';
    const run = g.sim.state.run;
    if (run.phase === 'choosing') { this.hud.setVisible(false); this.openPanel({ panel: 'death' }); return; }
    this.hud.setVisible(true);
    if (this.pendingBirth) {
      this.pendingBirth = false;
      this.introPending = true;
      this.hud.suppressBanner = true;
      this.openPanel({ panel: 'birth' });
    }
    this.lastChronicle = g.sim.state.chronicle[g.sim.state.chronicle.length - 1] ?? null;
  }

  async startRun(opts: { difficulty: Difficulty; statUpgrades: StatUpgrades; start?: 'birth' | 'lord' | 'hero'; heroClass?: 'knight' | 'archer' | 'thief'; story?: boolean }): Promise<void> {
    this.pendingBirth = true;
    this.seatPending = opts.start === 'lord';
    try {
      await this.host.startNewRun(opts);
    } catch (err) {
      this.pendingBirth = false;
      this.seatPending = false;
      throw err;
    }
  }

  private async continueRun(): Promise<void> {
    try {
      await this.host.continueRun();
    } catch (err) {
      console.error(err);
    }
  }

  /** From the pause menu and the game-over screen. The panels stay up (and the world paused) until the host has saved. */
  async leaveToMenu(then?: MenuView): Promise<void> {
    this.afterMenu = then ?? null;
    try {
      await this.host.quitToMenu();
    } finally {
      if (this.screen === 'game') this.setScreen('menu');
    }
  }

  // ---------------------------------------------------------------------------------- binding

  private bind(game: GameServices): void {
    this.unbind();
    const sim = game.sim;
    const ev = sim.events;
    const pid = (): PersonId => sim.state.run.playerId;
    const pause = new PauseController({
      paused: () => sim.clock.paused,
      pause: () => sim.dispatch({ type: 'pause' }).ok,
      resume: () => sim.dispatch({ type: 'resume' }).ok,
    });
    const offs: Array<() => void> = [];
    this.bound = { game, offs, pause };
    const eco = game.economy;
    const on = <K extends keyof SimEvents>(type: K, fn: (e: SimEvents[K]) => void): (() => void) => ev.on(type, safe(type, fn));
    offs.push(
      on('notify', (n) => { const f = feedForNotify(n, pid()); if (f) this.feed.push(f, this.clock); }),
      on('points', (p) => this.toasts.push(toastForPoints(p), this.clock)),
      on('skillLevel', (e) => { const t = toastForSkillLevel(e, pid()); if (t) this.toasts.push(t, this.clock); }),
      on('rankChanged', (e) => { const t = toastForRank(e, pid()); if (t) this.toasts.push(t, this.clock); }),
      on('action', (e) => {
        if (e.type !== 'completed' || e.actor !== pid() || !e.outcome.gains?.length) return;
        this.hud.addGains(e.outcome.gains.map((g) => gainChip(g, (ref) => { const good = eco.good(ref); return good ? goodIcon(good) : undefined; })));
      }),
      on('trade', (e) => { const f = feedForTrade(e, pid(), (item, qty) => eco.describe(item, qty)); if (f) this.feed.push(f, this.clock); }),
      on('opinion', (e) => { const f = feedForOpinion(e, pid(), (id) => this.nameOf(id)); if (f) this.feed.push(f, this.clock); }),
      on('travel', (e) => { const f = feedForTravel(e, (id) => this.placeName(id)); if (f) this.feed.push(f, this.clock); }),
      on('skip', (e) => {
        if (e.phase === 'start') this.hud.setSkipLabel(e.label);
        const f = feedForSkip(e);
        if (f) this.feed.push(f, this.clock);
      }),
      on('saved', () => this.hud.flashSaved(this.clock)),
      on('action', (e) => this.guide.noteAction(e, pid())),
      on('conversation', (e) => { if (e.phase === 'start' && e.actor === pid()) this.guide.noteConversation(); }),
      on('speedChanged', () => this.guide.noteSpeed()),
      on('chronicle', (e) => this.feedChronicle(e)),
      on('playerDied', () => this.onPlayerDied()),
      on('playerSwitched', (e) => this.onPlayerSwitched(e)),
      on('gameOver', (e) => this.onGameOver(e)),
      on('request', (e) => this.notice(noticeForRequest(e, this.noticeCtx()))),
      // (what befalls elsewhere a hero reads in the morning's letter: sim/hero/digest.ts)
      on('war', (e) => { if (!this.tale()) this.notice(noticeForWar(e, this.noticeCtx())); }),
      on('siege', (e) => { const c = this.noticeCtx(); if (!this.tale() || e.settlement === c.homeSettlement) this.notice(noticeForSiege(e, c)); }),
      on('raid', (e) => this.notice(noticeForRaid(e, this.noticeCtx()))),
      on('battle', (e) => { if (!this.tale() || e.playerPresent) this.notice(noticeForBattle(e, this.noticeCtx())); }),
      on('happening', (e) => this.notice(noticeForHappening(e, this.noticeCtx()))),
      on('objective', (e) => this.onObjective(e)),
      on('careerChanged', (e) => { if (isKnighting(e)) this.knights.push({ person: e.person, from: e.from, at: this.clock }); }),
      on('dayEnd', (e) => this.onDayEnd(e)),
      on('skip', (e) => { if (e.phase !== 'start' && this.summaryDay !== null) this.showSummarySoon(e.phase !== 'cancel' && !this.bound?.game.sim.hostileNear()); }),
    );
    // "Live as Godwin" in the action wheel (it only asks the UI to open the card)
    try { offs.push(sim.actions.register(liveAsProvider())); } catch (err) { console.error('could not add Live as to the wheel', err); }
    this.sound.bind(game);
    this.seenChronicle.clear();
    this.hud.reset();
    this.guide.reset(sim.state.seed);
  }

  private unbind(): void {
    const b = this.bound;
    this.sound.bind(null);
    this.summaryDay = null;
    this.lives.reset();
    this.knights = [];
    this.veilOpacity = 0;
    this.veil.style.opacity = '0';
    this.hud.arrival.hide();
    if (!b) { this.stack.clear(); return; }
    // close the panels while still bound so a pause the UI is holding is released with them
    this.stack.clear();
    b.pause.sync(false);
    this.bound = null;
    for (const off of b.offs) off();
    b.pause.forget();
    this.feed.clear();
    this.toasts.clear();
  }

  // ---------------------------------------------------------------------------------- events

  private onPlayerDied(): void {
    this.stack.clear();
    this.hud.setVisible(false);
    this.openPanel({ panel: 'death' });
  }

  /**
   * The character changed (taken up from the death screen, a list, the wheel, V, or by a tool). Closes what belonged to the old
   * life and sees the change across (`LifeSwitcher`: the camera glides to the new body when it is near, else the screen fades); then
   * the card says who you are now.
   */
  private onPlayerSwitched(e: SimEvents['playerSwitched']): void {
    this.stack.close('death');
    this.stack.close('liveAs');
    for (const p of [...this.stack.all()]) if (p.group === 'main' || p.group === 'dialogue' || p.group === 'trade') this.stack.close(p.id);
    this.hud.setVisible(true);
    this.hud.reset();
    // the toasts were about the old life (and the new one's tasks, said by the objectives module as the change was made, are on the card)
    this.toasts.clear();
    const g = this.bound?.game;
    if (!g) return;
    const to = g.sim.state.persons.get(e.to);
    if (!to) return;
    const arrival = this.lives.arrived(e);
    const card = whoNowCard(g, e.to, arrival?.doing);
    if (card) this.hud.arrival.show(card, this.clock);
    this.say('quest', e.reason === 'death' ? `You carry on as ${styledName(to)}.` : `You are now ${styledName(to)}.`);
  }

  /** Called by the panels (`ctx.liveAs`): crosses to another life, with the glide or the fade. */
  liveAs(id: PersonId, opts: { reason?: LiveAsReason } = {}): { ok: boolean; reason?: string } {
    if (!this.bound || this.screen !== 'game') return { ok: false, reason: 'There is no game to change in.' };
    return this.lives.liveAs(id, opts.reason ?? 'choose');
  }

  /** Every frame: the clock of the glide or fade, the veil over the screen, and "Rule this town" opening the seat of government. */
  private stepLives(dt: number): void {
    const ruler = this.lives.step(dt);
    const v = this.lives.veil;
    if (Math.abs(v - this.veilOpacity) > 0.004 || (v === 0 && this.veilOpacity !== 0)) { this.veilOpacity = v; this.veil.style.opacity = v.toFixed(3); }
    const g = this.bound?.game;
    if (ruler !== null && g) {
      const realm = g.sim.services.realm ?? g.realm;
      let can = true;
      try { can = realm ? realm.canRule(ruler) : true; } catch { can = true; }
      if (can) this.openPanel({ panel: 'ext', name: 'ruler' });
    }
  }

  /**
   * A knighthood (docs/CIV.md §9): the player's own (their liege, a lord, valour on the field) or one of their men dubbed by their hand
   * gets a scene card — the vigil in the church, the accolade. In a fight it waits as a notice instead of seizing the screen.
   */
  private flushKnights(): void {
    if (this.knights.length === 0 || !this.bound) return;
    const g = this.bound.game;
    const st = g.sim.state;
    // the chronicle line is written just after the event: read it a frame later
    const ready = this.knights.filter((k) => this.clock - k.at >= 0.05);
    if (ready.length === 0) return;
    this.knights = this.knights.filter((k) => !ready.includes(k));
    const me = st.run.playerId;
    for (const k of ready) {
      const data: AccoladeData = classifyAccolade(st.chronicle, k.person, me, k.from);
      // the player's own knighthood, or a man of theirs dubbed by the player's hand
      if (k.person !== me && !(data.kind === 'player' && data.by === me)) continue;
      const req: PanelRequest = { panel: 'ext', name: 'accolade', id: k.person, data };
      const knight = st.persons.get(k.person);
      const inFight = !!g.player.hud()?.combat?.engaged;
      if (inFight) {
        this.toasts.push({ tone: 'gold', icon: 'crown', title: k.person === me ? 'You are made a knight' : `${knight?.first ?? 'A man'} is made a knight`, text: 'Read what happened.', ttl: 16, key: `accolade:${k.person}`, action: { label: 'Read it', request: req } }, this.clock);
      } else this.openPanel(req);
    }
  }

  private onGameOver(e: SimEvents['gameOver']): void {
    this.pendingGameOver = e;
    // the last of the line dies first: the death screen stays, and its Continue leads here
    if (this.stack.has('death')) return;
    this.stack.clear();
    this.hud.setVisible(false);
    this.openPanel({ panel: 'gameover', summary: e });
  }

  private onEncounter(): void {
    const t = this.bound?.game.player.hud()?.travel;
    if (!t || t.phase !== 'encounter') return;
    const key = `${t.to}:${t.encounter?.label ?? ''}:${Math.round(t.progress * 100)}`;
    if (key === this.lastEncounterKey) return;
    this.lastEncounterKey = key;
    if (!this.stack.has('encounter')) this.openPanel({ panel: 'encounter' });
  }

  /** Is the player the hero of the tale? */
  private tale(): boolean { return !!this.bound?.game.sim.services.hero?.save(); }
  private notice(t: ToastInput | null): void {
    if (t && this.screen === 'game') this.toasts.push(t, this.clock);
  }

  /** Lookups the notice mappers need: who the player is, whose wars concern them, which page a request belongs on. */
  private noticeCtx(): NoticeCtx {
    const g = (this.bound as Bound).game;
    const sim = g.sim;
    const pid = sim.state.run.playerId;
    const me = (): ReturnType<typeof sim.state.persons.get> => sim.state.persons.get(pid);
    type Pol = { liegeOf?(h: number): number; inbox?(): ReadonlyArray<{ id: number; text: string; to: number }>; petitions?(p: number): ReadonlyArray<{ id: number; text: string }> };
    type Hap = { requests?(): ReadonlyArray<{ id: number; text: string }> };
    const pol = sim.services.politics as unknown as Pol | undefined;
    const hap = sim.services.happenings as unknown as Hap | undefined;
    const mil = sim.services.military as { lordHouse?(s: number): number } | undefined;
    return {
      homeSettlement: me()?.settlement ?? 0,
      houseName: (id) => sim.state.houses.get(id)?.name ?? 'unknown',
      placeName: (id) => this.placeName(id),
      personName: (id) => this.nameOf(id),
      inFight: () => !!g.player.hud()?.combat?.engaged,
      houseConcerns: (id) => {
        const p = me();
        if (!p) return false;
        if (id === p.house) return true;
        const lord = mil?.lordHouse?.(p.settlement) ?? 0;
        const chain = new Set<number>([p.house, lord]);
        for (const start of [p.house, lord]) { let x = start; for (let i = 0; i < 4 && x; i++) { x = pol?.liegeOf?.(x) ?? 0; if (x) chain.add(x); } }
        chain.delete(0);
        return chain.has(id) || (pol?.liegeOf?.(id) !== undefined && chain.has(pol.liegeOf(id) as number));
      },
      requestPage: (e) => {
        if (hap?.requests?.().some((r) => r.id === e.id && r.text === e.text)) return 'journal';
        const p = me();
        if (p && pol?.inbox?.().some((l) => l.id === e.id && l.text === e.text && l.to === p.house)) return 'letters';
        if (pol?.petitions?.(pid).some((x) => x.id === e.id && x.text === e.text)) return 'petitions';
        return null;
      },
    };
  }

  private readonly seenChronicle = new Set<string>();

  private feedChronicle(e: ChronicleEntry): void {
    const g = this.bound?.game;
    if (!g) return;
    // the same entry can arrive as an event and again through the poll
    const key = `${e.day}|${e.kind}|${e.text}`;
    if (this.seenChronicle.has(key)) return;
    this.seenChronicle.add(key);
    if (this.seenChronicle.size > 200) this.seenChronicle.delete(this.seenChronicle.values().next().value as string);
    const player = g.sim.state.persons.get(g.sim.state.run.playerId);
    if (!player) return;
    const family = new Set(familyOf(g.sim.state, player, 3).keys());
    const f = feedForChronicle(e, family);
    if (f) this.feed.push(f, this.clock);
  }

  /** The sim core only appends to `state.chronicle`; new entries about the family become feed lines. */
  private pollChronicle(): void {
    const g = this.bound?.game;
    if (!g) return;
    const list = g.sim.state.chronicle;
    if (!list.length) return;
    let i = list.length - 1;
    const fresh: ChronicleEntry[] = [];
    while (i >= 0 && list[i] !== this.lastChronicle && fresh.length < 12) { fresh.push(list[i]); i--; }
    if (!fresh.length) return;
    this.lastChronicle = list[list.length - 1];
    for (let k = fresh.length - 1; k >= 0; k--) this.feedChronicle(fresh[k]);
  }

  // ---------------------------------------------------------------------------------- objectives and the day

  /** A task was added, moved on or finished: say so, and draw the eye to the tracker. */
  private onObjective(e: SimEvents['objective']): void {
    this.hud.tracker.flash(e.phase === 'added' ? 'added' : e.phase === 'progress' ? 'progress' : 'done');
    // the tasks of a life just taken up are on the "who you are now" card: not one toast each on top of it
    if (e.phase === 'added') { if (!this.hud.arrival.settling(this.clock)) this.toasts.push({ tone: 'lapis', icon: 'flag', title: 'A new task', text: e.title, ttl: 6, key: `obj-${e.id}` }, this.clock); }
    else if (e.phase === 'done') this.toasts.push({ tone: 'gold', icon: 'check', title: 'Task done', text: e.title, ttl: 6, key: `obj-${e.id}` }, this.clock);
    else if (e.phase === 'failed' || e.phase === 'expired') this.toasts.push({ tone: 'vermilion', icon: 'warning', title: e.phase === 'failed' ? 'Task failed' : 'Task lapsed', text: e.title, ttl: 6, key: `obj-${e.id}` }, this.clock);
  }

  /** The player's day closed: show the summary when they wake (a skip of time is on), or offer it if they are up at midnight. */
  private onDayEnd(e: SimEvents['dayEnd']): void {
    this.summaryDay = e.day;
    const g = this.bound?.game;
    // asleep (a skip of time is on): the card waits for the waking. Up at midnight: a note you may open, never a page that
    // stops the world in the middle of whatever you are doing.
    if (g && !g.sim.view.clock().skipping) this.showSummarySoon(false);
  }

  private showSummarySoon(asWoken: boolean): void {
    const day = this.summaryDay;
    if (day === null || !this.bound) return;
    const g = this.bound.game;
    // up again on the same day (a nap): the day is not done, and its page waits for the morning
    if (asWoken && Math.floor(g.sim.view.clock().absDay) <= day) return;
    this.summaryDay = null;
    if (!g.objectives?.daySummary(day)) return;
    // woken to a host at the walls, or to a fight: no page between a man and his enemy
    const inField = !!g.campaign?.phase() || !!g.sim.services.combat?.isFighting(g.sim.state.run.playerId);
    if (asWoken && !inField && this.screen === 'game' && !this.stack.top()) this.openPanel({ panel: 'daysummary', day });
    else this.toasts.push({ tone: 'gold', icon: 'sunrise', title: 'A day is done', text: 'See what it brought.', ttl: 12, key: 'daysummary', action: { label: 'Read it', request: { panel: 'daysummary', day } } }, this.clock);
  }

  // ---------------------------------------------------------------------------------- panels

  private makeCtx(holder: { panel: UiPanel | null; cleanups: Array<() => void> }): PanelCtx {
    const g = (this.bound as Bound).game;
    const sim = g.sim;
    return {
      host: this.host, game: g, sim, eco: g.economy, social: g.social, player: g.player, zone: g.zone,
      playerId: () => sim.state.run.playerId,
      settings: () => this.host.settings(),
      now: () => this.clock,
      open: (req) => this.openPanel(req),
      close: () => { if (holder.panel) this.stack.close(holder.panel.id); },
      closeId: (id) => { this.stack.close(id); },
      listen: (type, fn) => { holder.cleanups.push(sim.events.on(type, safe(`panel ${type}`, fn))); },
      interval: (ms, fn) => { const t = window.setInterval(fn, ms); holder.cleanups.push(() => window.clearInterval(t)); },
      say: (kind, text) => this.say(kind, text),
      toast: (t) => this.toasts.push(t, this.clock),
      confirm: (o) => this.confirm(o),
      dispatch: (cmd: Command): CommandResult => sim.dispatch(cmd),
      nameOf: (id) => this.nameOf(id),
      placeName: (id) => this.placeName(id),
      describe: (key, qty) => g.economy.describe(key, qty),
      toLocal: (p) => { const s = this.scale || 1; return { x: p.x / s, y: p.y / s }; },
      pins: this.pins,
      nav: this.hud.nav,
      liveAs: (id, opts) => this.liveAs(id, opts),
      noteOpened: (id) => this.guide.notePanel(id),
    };
  }

  private confirm(o: ConfirmOptions): void {
    this.openPanel({ panel: 'confirm', options: o });
  }

  private onPanelShown(p: UiPanel): void {
    this.panelLayer.appendChild(p.el);
    this.guide.notePanel(p.id);
    p.mount?.();
    if (p.captures && document.pointerLockElement) document.exitPointerLock?.();
  }

  private onPanelHidden(p: UiPanel): void {
    if (p.id === 'dialogue' && this.bound) {
      // a conversation must not outlive its panel — unless the panel was only replaced by a fresh one for the same talk
      const social = this.bound.game.social;
      queueMicrotask(() => {
        if (this.stack.has('dialogue')) return;
        const cur = social.current();
        if (cur) social.end(cur.id);
      });
    }
    if (p.id === 'birth' && this.introPending && this.bound) {
      this.introPending = false;
      queueMicrotask(() => { if (this.bound && !this.stack.top()) this.openPanel({ panel: 'intro' }); });
    }
    // a lord's run: after the reveal, the intro and the tour, the seat of government opens (the first orders are given there)
    if ((p.id === 'intro' || p.id === 'tour') && this.seatPending) {
      queueMicrotask(() => {
        if (!this.bound || this.stack.has('intro') || this.stack.has('tour') || this.stack.has('birth')) return;
        this.seatPending = false;
        this.openPanel({ panel: 'ext', name: 'ruler' });
      });
    }
    const rec = this.records.get(p);
    this.records.delete(p);
    if (rec) for (const c of rec.cleanups) c();
    p.dispose?.();
    this.tooltips.hide();
    if (this.root.classList.contains('mu-still')) { p.el.remove(); return; }
    // fading out: no longer clickable or focusable, so a panel opened right after cannot be confused with it
    p.el.classList.add('leaving');
    p.el.inert = true;
    p.el.setAttribute('aria-hidden', 'true');
    window.setTimeout(() => p.el.remove(), 130);
  }

  private toggleOrOpen(req: PanelRequest): void {
    const id = req.panel;
    if (this.stack.has(id)) { this.stack.close(id); return; }
    this.openPanel(req);
  }

  private say(kind: FeedKind, text: string): void { this.feed.push({ kind, text }, this.clock); }

  private nameOf(id: PersonId): string {
    const p = this.bound?.game.sim.state.persons.get(id);
    return p ? fullName(p) : 'someone';
  }

  private placeName(id: number): string {
    const sim = this.bound?.game.sim;
    return sim ? settlementName(sim.world, id) || 'the road' : 'the road';
  }

  // ---------------------------------------------------------------------------------- pause and settings

  private menuPauseSetting(): boolean { return this.host.settings().pauseInMenus ?? true; }

  private syncPause(): void {
    const b = this.bound;
    if (!b) return;
    b.pause.sync(this.stack.wantsPause(this.menuPauseSetting()));
  }

  private syncHudDim(): void {
    this.hud.setDimmed(this.stack.all().some((p) => p.hidesHud));
  }

  private syncMenuPauseSetting(): void {
    const v = this.menuPauseSetting();
    if (v !== this.lastMenuPause) { this.lastMenuPause = v; this.syncPause(); }
  }

  private onSettingsChanged(): void {
    this.applySettings();
    this.syncPause();
  }

  private effectiveScale(): number { return effectiveScale(this.host.settings().uiScale, window.innerWidth, window.innerHeight); }

  private applySettings(): void {
    const s = this.effectiveScale();
    this.scale = s;
    scaleRoot(this.root, s);
    this.tooltips.setScale(s);
    this.hud.resized();
  }

  // ---------------------------------------------------------------------------------- keyboard

  private onKeyDown(e: KeyboardEvent): void {
    // the keys as the player set them: from here on a press is the action it stands for (player/keybinds.ts)
    const code = isTypingTarget(e.target) || this.screen !== 'game' ? e.code : canon(e.code);
    if (e.repeat && code !== 'ArrowUp' && code !== 'ArrowDown') {
      if (code === 'Tab' && this.screen === 'game') e.preventDefault();
      return;
    }
    const intent = keyIntent(code, { typing: isTypingTarget(e.target), ctrl: e.ctrlKey, alt: e.altKey, meta: e.metaKey });
    if (this.screen === 'game' && code === 'Tab' && !e.ctrlKey && !e.altKey && !e.metaKey && !isTypingTarget(e.target)) e.preventDefault();
    // civilization pass: module hotkeys (the battle HUD's troop groups and tactical view) come before the UI's own keys
    if (this.screen === 'game' && this.bound && !e.ctrlKey && !e.altKey && !e.metaKey && !isTypingTarget(e.target)) {
      const top = this.stack.top();
      const held = !!top && (top.group === 'screen' || top.group === 'dialogue' || top.group === 'trade' || top.escape === 'ignore'
        // (a card with numbered answers has the numbers: they are not for the bar at the foot of the screen)
        || (top.captures && !!top.key && /^(Digit|Numpad)/.test(code)));
      if (!held && runHotkeys(code, e, this.extCtx)) { e.preventDefault(); e.stopPropagation(); return; }
    }
    // the task card: 0 opens the whole of what is asked, and 0 closes it again (no pointer needed)
    if (code === KEYMAP.ui.task && this.screen === 'game' && this.bound && !this.stack.top() && !e.ctrlKey && !e.altKey && !e.metaKey && !isTypingTarget(e.target)) {
      if (this.hud.tracker.toggle()) { e.preventDefault(); e.stopPropagation(); }
      return;
    }
    // owner's pass: [ and ] go straight to the previous / next of your own people (household, House, men in your service), no card
    if ((code === 'BracketLeft' || code === 'BracketRight') && this.screen === 'game' && this.bound && !this.stack.top() && !isHeroRun(this.bound.game.sim)
      && !e.ctrlKey && !e.altKey && !e.metaKey && !isTypingTarget(e.target)) {
      const g = this.bound.game;
      const next = nextOfYourPeople(g, g.sim.state.run.playerId, code === 'BracketRight' ? 1 : -1);
      if (next === null) this.say('info', 'There is nobody of your own here to go on as. V on anyone, or People (the bar), to choose.');
      else { const r = this.liveAs(next, { reason: 'choose' }); if (!r.ok) this.say('warn', r.reason ?? 'Not now.'); }
      e.preventDefault(); e.stopPropagation();
      return;
    }
    if (!intent) return;
    if (this.screen === 'menu') {
      if (intent.type === 'escape' && this.menu.back()) { e.preventDefault(); e.stopPropagation(); }
      return;
    }
    if (this.screen !== 'game' || !this.bound) return;
    // a bout of work is being played: its keys (J, and K for seed and cover) are the game's; a key the game does not use
    // keeps its page (K the realm), and with steel out the HUD runs no game, so J and K stay the weapon's (docs/WORK.md)
    if ((code === 'KeyJ' || code === 'KeyK') && this.hud.mini.active && !this.stack.top() && !isTypingTarget(e.target) && !this.bound.game.player.drawn?.()) {
      if (this.hud.mini.press(code === 'KeyJ' ? 'J' : 'K')) { e.preventDefault(); e.stopPropagation(); return; }
    }
    // with steel out, J and K strike and guard (the input layer's), not the ledger and the realm pages
    if ((code === KEYMAP.input.strike || code === KEYMAP.input.guard) && this.bound.game.player.drawn?.() && !this.stack.top()) return;
    if (intent.type === 'escape') {
      if (this.handleEscape()) { e.preventDefault(); e.stopPropagation(); }
      return;
    }
    if (this.dispatchKey(intent, e)) { e.preventDefault(); e.stopPropagation(); }
  }

  private dispatchKey(intent: KeyIntent, e: KeyboardEvent): boolean {
    const top = this.stack.top();
    if (intent.type === 'toggle') {
      // screens (pause, death, birth…) and conversations own the keyboard
      if (top && (top.group === 'screen' || top.group === 'dialogue' || top.group === 'trade' || top.escape === 'ignore')) return false;
      if (this.bound?.game.sim.state.run.phase !== 'alive') return false;
      // hero pass (docs/HERO.md), and the owner's "fewer buttons": a hero run has three pages (U the hero, his tale, his gear and bag and his men,
      // M the map), Z to rest and F1 for help; every other page key does nothing (the pause menu lists those pages)
      const sim = this.bound?.game.sim;
      if (sim && isHeroRun(sim)) {
        const tab = intent.panel === 'ruler' ? 'hero' : null;
        if (tab) { if (this.stack.has('hero')) this.stack.close('hero'); else this.openPanel({ panel: 'ext', name: 'hero', data: { tab } }); return true; }
        // (B: the saddlebags, standing by his horse)
        if (intent.panel === 'builder') {
          if (this.stack.has('saddle')) { this.stack.close('saddle'); return true; }
          const why = sim.services.wilds?.packs?.shut?.();
          if (why === undefined) return false;
          if (why) this.toasts.push({ tone: 'plain', icon: 'horse', title: why, ttl: 4, key: 'saddle' }, this.clock);
          else this.openPanel({ panel: 'ext', name: 'saddle' });
          return true;
        }
        // (C: his men, when he has any; in a battle C is battle mode, src/ui/hud/battle.ts)
        const men = intent.panel === 'command' ? (sim.services.hero as { view?(): { war: { retinue: number; company: unknown } } | null } | undefined)?.view?.()?.war : undefined;
        if (!HERO_KEYS.has(intent.panel) && !(men && (men.retinue > 0 || men.company || commandOpen(sim)))) return false;
      }
      // the "What now?" card is a part of the HUD, not a page
      if (intent.panel === 'whatNow') {
        if (top) return false;
        this.hud.whatNow.toggle();
        return true;
      }
      this.togglePanelKey(intent.panel);
      return true;
    }
    try {
      if (top?.key?.(intent, e)) return true;
    } catch (err) {
      console.error(`panel "${top?.id}" failed on a key`, err);
      return false;
    }
    if (intent.type === 'enter' && !top) {
      const req = this.toasts.pendingAction();
      if (req) { this.toasts.dismissAction(); this.openPanel(req); return true; }
    }
    return false;
  }

  private togglePanelKey(key: PanelKey): void {
    const sim = this.bound?.game.sim;
    if (!sim) return;
    // C opens the command panel (military module) when there is one, else the household page of the ledger
    let target = panelForKey(key, (needs) => hasModule(sim, needs));
    // a hero with men and no field of battle about him: the page of his men (follow, stay, the pigeon); in a battle, the command of it
    if (key === 'command' && isHeroRun(sim) && !this.inBattle()) {
      const hero = sim.services.hero as { view?(): { war: { retinue: number; company: unknown } } | null } | undefined, w = hero?.view?.()?.war;
      // (once hosts are his to send, C is the war map; his own few men are on the Hero page)
      if (commandOpen(sim)) target = { request: { panel: 'ext', name: 'warmap' }, panelId: 'warmap' };
      else if (w && (w.retinue > 0 || w.company)) target = { request: { panel: 'ext', name: 'hero', data: { tab: 'men' } }, panelId: 'hero' };
    }
    if (!target) return;
    if (this.stack.has(target.panelId)) this.stack.close(target.panelId);
    else this.openPanel(target.request);
  }

  /** Is he in a field battle or a siege with troops to command? */
  private inBattle(): boolean {
    const groups = this.bound?.game.sim.services.military?.battleGroups?.('own');
    return !!groups && groups.length > 0;
  }

  /** Esc: wake from a skip, close the top panel (or step back inside it), else open the pause menu. */
  private handleEscape(): boolean {
    if (this.screen === 'menu') return this.menu.back();
    if (this.screen !== 'game' || !this.bound) return false;
    const now = performance.now();
    if (now - this.lastEscapeAt < ESCAPE_DEBOUNCE_MS) return true;
    this.lastEscapeAt = now;
    // while the mouse is looking, Esc gives it back and does nothing more with that press (it never opens the menu for it)
    if (this.host.releaseMouseLook?.()) return true;
    const g = this.bound.game;
    if (g.sim.view.clock().skipping) { g.sim.dispatch({ type: 'cancelSkip' }); return true; }
    const top = this.stack.top();
    if (top) {
      if (top.onEscape?.()) return true;
      this.stack.escape();
      return true;
    }
    if (this.hud.whatNow.isOpen()) { this.hud.whatNow.close(); return true; }
    if (this.hud.arrival.isOn()) { this.hud.arrival.hide(); return true; }
    if (g.sim.state.run.phase !== 'alive') return true;
    this.openPanel({ panel: 'pause' });
    return true;
  }

  // used by panels through the pause menu
  get game(): GameServices | null { return this.bound?.game ?? null; }

  profileGold(): number { return levelProfile(this.host.profile()).legacyGold; }
}

export function createUiApp(parent: HTMLElement, host: UiHost): UiApp { return new UiApp(parent, host); }
