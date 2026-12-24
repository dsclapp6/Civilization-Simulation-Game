// The main menu and run start: title screen → difficulty and how to begin (born into a family, with the Legacy stat shop, or as a
// lord of a manor of one's own) (→ loading → birth reveal, which the controller shows). Also the records page and the settings page.
import type { Difficulty } from '../../core/domain';
import { STATS } from '../../core/domain';
import { levelProfile } from '../../sim/legacy';
import { h, svgEl } from '../core/dom';
import { thousands, trim } from '../core/format';
import { icon, type IconName } from '../core/icons';
import { STAT_ICON } from '../core/iconMap';
import { corners } from '../core/ornament';
import { DIFFICULTIES, DIFFICULTY_NOTE, STAT_INFO } from '../core/text';
import { button, chip, heading, pips } from '../components/widgets';
import type { StatUpgrades } from '../../sim/legacy';
import type { LoadEntry, UiHost } from '../types';
import { MAX_RANKS_PER_STAT, SHOP_BASE_STAT, StatShop } from './shop';
import { settingsBody } from './settings';
import { CLASSES } from '../../sim/hero/progress';
import { pathsOf } from '../../sim/hero/skills';
import type { HeroClass } from '../../sim/hero/types';

export type MenuView = 'main' | 'load' | 'difficulty' | 'shop' | 'class' | 'records' | 'settings';

export interface MenuDeps {
  host: UiHost;
  /** Start a run (the controller shows loading and the birth reveal). */
  startRun(opts: { difficulty: Difficulty; statUpgrades: StatUpgrades; start?: 'birth' | 'lord' | 'hero'; heroClass?: HeroClass; story?: boolean }): Promise<void>;
  continueRun(): void;
  /** Loads a game from the Load game page (or begins a ready-made one). */
  loadGame?(id: string, start?: string): void;
  onSettingsChanged(): void;
}

const TIER_ICON: Record<Difficulty, IconName> = { squire: 'shield', knight: 'helm', lord: 'castle', king: 'crown' };
export class MenuLayer {
  readonly el = h('div.mu-menu.mu-hide');
  private readonly stage = h('div.mu-menu-stage');
  private view: MenuView = 'main';
  private difficulty: Difficulty = 'knight';
  /** How the run begins: one hero of a class (the default, docs/HERO.md), the birth lottery with the Legacy shop, or a lord with a manor of his own. */
  private startKind: 'birth' | 'lord' | 'hero' = 'hero';
  private heroClass: HeroClass = 'knight';
  /** The story mode of a hero run (docs/STORY.md). */
  private story = true;
  private shop: StatShop;
  private saved = false;
  /** What the Load game page lists. */
  private games: LoadEntry[] = [];
  private starting = false;
  private error = '';

  constructor(private readonly deps: MenuDeps) {
    this.shop = new StatShop(this.gold());
    this.el.append(h('div.mu-menu-bg'), this.stage);
    this.stage.addEventListener('keydown', e => {
      if (this.view !== 'main' || !['ArrowDown', 'ArrowUp'].includes(e.key)) return;
      const buttons = [...this.stage.querySelectorAll<HTMLButtonElement>('.mu-menu-card button')];
      const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
      const next = current < 0 ? 0 : (current + (e.key === 'ArrowUp' ? -1 : 1) + buttons.length) % buttons.length;
      buttons[next]?.focus();
      e.preventDefault();
    });
  }

  private gold(): number { return levelProfile(this.deps.host.profile()).legacyGold; }

  show(): void { this.el.classList.remove('mu-hide'); }
  hide(): void { this.el.classList.add('mu-hide'); }
  get visible(): boolean { return !this.el.classList.contains('mu-hide'); }
  get current(): MenuView { return this.view; }

  /** Back one step. Returns true if the menu handled it. */
  back(): boolean {
    if (this.starting) return true;
    switch (this.view) {
      case 'main': return false;
      case 'shop': this.go('difficulty'); return true;
      default: this.go('main'); return true;
    }
  }

  /** Opens the menu at `view`, refreshing the saved-run flag. */
  open(view: MenuView = 'main'): void {
    this.starting = false;
    this.error = '';
    this.shop.setGold(this.gold());
    this.show();
    this.go(view);
    void this.deps.host.hasSavedRun().then((has) => {
      if (has !== this.saved) { this.saved = has; if (this.view === 'main') this.go('main'); }
    }).catch(() => undefined);
  }

  go(view: MenuView): void {
    const element = document.activeElement;
    const same = view === this.view && element instanceof HTMLElement && this.stage.contains(element);
    const key = same ? element.dataset.choice : undefined;
    const scroll = same ? this.stage.querySelector('.mu-win-body')?.scrollTop : 0;
    this.view = view;
    this.el.dataset.view = view;
    this.stage.classList.toggle('wide', view === 'difficulty' || view === 'shop' || view === 'class');
    this.stage.replaceChildren(this.build(view));
    const body = this.stage.querySelector('.mu-win-body');
    if (body && scroll) body.scrollTop = scroll;
    if (key) this.stage.querySelector<HTMLElement>(`[data-choice="${key}"]`)?.focus({ preventScroll: true });
  }

  setError(text: string): void { this.error = text; this.starting = false; if (this.view === 'shop' || this.view === 'difficulty' || this.view === 'class') this.go(this.view); }

  private build(view: MenuView): HTMLElement {
    switch (view) {
      case 'main': return this.mainView();
      case 'load': return this.loadView();
      case 'difficulty': return this.difficultyView();
      case 'shop': return this.shopView();
      case 'class': return this.classView();
      case 'records': return this.recordsView();
      case 'settings': return this.settingsView();
    }
  }

  // ---- title ----

  private mainView(): HTMLElement {
    const host = this.deps.host;
    let lastVolume = host.settings().volume || 0.7;
    const sound = h('button', { type: 'button' });
    const syncSound = () => {
      const muted = !host.settings().volume;
      sound.setAttribute('aria-label', muted ? 'Enable sound' : 'Mute sound');
      sound.replaceChildren(icon(muted ? 'sound_off' : 'sound', 25));
    };
    sound.onclick = () => {
      if (host.settings().volume) lastVolume = host.settings().volume;
      host.setSettings({ volume: host.settings().volume ? 0 : lastVolume });
      this.deps.onSettingsChanged();
      syncSound();
    };
    syncSound();
    const expand = h('button', { type: 'button', 'aria-label': 'Toggle fullscreen' },
      svgEl('svg', { width: 21, height: 21, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.8' },
        svgEl('path', { d: 'M3 9V3h6m6 0h6v6m0 6v6h-6M9 21H3v-6' })));
    expand.onclick = () => {
      const change = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
      void change.catch(() => { expand.hidden = true; });
    };
    return h('div.mu-menu-main', null,
      h('div.mu-title-block', null,
        h('div.mu-regalia', { 'aria-hidden': 'true' }),
        h('h1.mu-title', null, 'Millennia'),
        h('div.mu-filigree', { 'aria-hidden': 'true' }, h('i'))),
      h('nav.mu-menu-card', { 'aria-label': 'Main menu' },
        this.saved ? button('Continue', { variant: 'primary', icon: 'play', onClick: () => this.deps.continueRun() }) : null,
        host.loadGames && this.deps.loadGame ? button('Load Game', { icon: 'book', onClick: () => this.openLoad() }) : null,
        button('New Game', { variant: this.saved ? '' : 'primary', icon: 'swords', onClick: () => { this.startKind = 'hero'; this.go('class'); } }),
        button('Settings', { icon: 'cog', onClick: () => this.go('settings') })),
      h('div.mu-utilities', null, sound, document.fullscreenEnabled ? expand : null));
  }

  // ---- load a game ----

  private openLoad(): void {
    void this.deps.host.loadGames?.().then((l) => { this.games = l; this.go('load'); }).catch(() => undefined);
  }

  private loadView(): HTMLElement {
    const load = (id: string, start?: string): void => { if (this.starting) return; this.starting = true; this.deps.loadGame?.(id, start); };
    const rows = this.games.map((g) => h('div.mu-card.mu-load', { 'data-game': g.id },
      h('div.mu-tier-top', null,
        h('span.mu-tier-ico', null, icon(g.id === 'assault' ? 'castle' : 'book', 24)),
        h('div', null, h('h4', null, g.title), g.starts.length ? h('div.mu-dim.mu-ital.mu-small', null, 'A game made ready for you') : null)),
      h('p.mu-small.mu-ink2', null, g.about),
      h('div.mu-row.mu-wrap.mu-gap-6', null,
        g.saved ? button('Continue', { variant: 'primary', icon: 'play', onClick: () => load(g.id) }) : null,
        g.starts.map((s, i) => button(s.label, { variant: !g.saved && i === 0 ? 'primary' : '', icon: s.icon, onClick: () => load(g.id, s.id) })))));
    const win = h('section.mu-win.md', null, corners(),
      h('header.mu-win-head', null, h('span.mu-win-ico', null, icon('book', 22)), h('h2', null, 'Load a game')),
      h('div.mu-win-body', null, rows),
      h('footer.mu-win-foot', null, button('Back', { icon: 'chev_left', onClick: () => this.go('main') })),
    );
    return h('div.mu-menu-single', null, win);
  }

  // ---- records ----

  private recordsView(): HTMLElement {
    const lp = levelProfile(this.deps.host.profile());
    const stat = (ico: IconName, label: string, value: string, note: string): HTMLElement =>
      h('div.mu-record', null,
        h('div.mu-record-ico', null, icon(ico, 26)),
        h('div.mu-record-value', null, value),
        h('div.mu-record-label', null, label),
        h('div.mu-record-note', null, note));
    const win = h('section.mu-win.md', null, corners(),
      h('header.mu-win-head', null, h('span.mu-win-ico', null, icon('crown', 22)), h('h2', null, 'Records'), h('span.mu-win-sub', null, 'The Medieval level')),
      h('div.mu-win-body', null,
        h('div.mu-grid.c2', null,
          stat('star', 'Best score', thousands(lp.bestScore), 'Points at the end of your finest run'),
          stat('map', 'Most of the continent ruled', `${trim(lp.bestContinentPct, 1)}%`, 'Land under your House’s titles, vassals included'),
          stat('book', 'Runs played', thousands(lp.runsPlayed), 'Each run is a new continent and a new life'),
          stat('coin', 'Legacy gold', thousands(lp.legacyGold), 'Kept forever; buys stat ranks for your next birth'),
        ),
        h('p.mu-dim.mu-small.mu-ital', { style: { marginTop: '14px' } }, 'Points earned in a run become Legacy gold at one gold for every ten points, multiplied by the difficulty you chose.'),
      ),
      h('footer.mu-win-foot', null, button('Back', { icon: 'chev_left', onClick: () => this.go('main') })),
    );
    return h('div.mu-menu-single', null, win);
  }

  // ---- settings ----

  private settingsView(): HTMLElement {
    const win = h('section.mu-win.md', null, corners(),
      h('header.mu-win-head', null, h('span.mu-win-ico', null, icon('cog', 22)), h('h2', null, 'Settings')),
      h('div.mu-win-body', null, settingsBody(this.deps.host, () => this.deps.onSettingsChanged())),
      h('footer.mu-win-foot', null, button('Back', { icon: 'chev_left', onClick: () => this.go('main') })),
    );
    return h('div.mu-menu-single', null, win);
  }

  // ---- run start: difficulty ----

  private stepper(active: number): HTMLElement {
    const steps = this.startKind === 'lord' ? ['Difficulty', 'Your seat'] : this.startKind === 'hero' ? ['Difficulty', 'Your class', 'Your lord'] : ['Difficulty', 'Legacy shop', 'Your birth'];
    const el = h('ol.mu-stepper');
    steps.forEach((s, i) => el.appendChild(h('li', { class: i === active ? 'on' : i < active ? 'done' : '' }, h('b', null, String(i + 1)), s)));
    return el;
  }

  private difficultyView(): HTMLElement {
    const cards = DIFFICULTIES.map((d) => {
      const sel = d.id === this.difficulty;
      const card = h('div.mu-card.click.mu-tier', { class: sel ? 'sel' : '', role: 'radio', 'aria-checked': String(sel), tabindex: '0' },
        h('div.mu-tier-top', null,
          h('span.mu-tier-ico', null, icon(TIER_ICON[d.id], 24)),
          h('div', null, h('h4', null, d.name), h('div.mu-dim.mu-ital.mu-small', null, d.tagline))),
        chip(`Legacy gold ×${d.gold}`, 'gold', 'coin', 'Points convert to Legacy gold at this rate'),
        h('ul.mu-bullets', null, d.changes.map((c) => h('li', null, c))),
        sel ? h('span.mu-tier-check', null, icon('check', 16)) : null,
      );
      const pick = (): void => { this.difficulty = d.id; this.go('difficulty'); };
      card.addEventListener('click', pick);
      card.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
      return card;
    });
    const win = h('section.mu-win.xl', null, corners(),
      h('header.mu-win-head', null, h('span.mu-win-ico', null, icon('shield', 22)), h('h2', null, 'A New Run'), h('span.mu-win-sub', null, 'A new continent, a new life')),
      h('div.mu-win-body', null,
        this.stepper(0),
        heading('Choose your trial', 'swords'),
        h('div.mu-grid.c4.mu-tiers', { role: 'radiogroup' }, cards),
        h('p.mu-dim.mu-small.mu-ital', { style: { marginTop: '12px' } }, DIFFICULTY_NOTE),
        heading('How do you begin?', 'crown'),
        h('div.mu-grid.c3.mu-starts', { role: 'radiogroup' }, [this.startCard('hero'), this.startCard('birth'), this.startCard('lord')]),
        this.error ? h('p.mu-bad.mu-bold', { style: { marginTop: '10px' } }, this.error) : null,
      ),
      h('footer.mu-win-foot', null,
        button('Back', { icon: 'chev_left', onClick: () => this.go('main') }),
        h('div.mu-grow'),
        this.startKind === 'lord'
          ? button(this.starting ? 'Making the world…' : 'Begin as a lord', { variant: 'primary', size: 'big', icon: 'play', disabled: this.starting, onClick: () => this.begin() })
          : this.startKind === 'hero'
            ? button('Choose your class', { variant: 'primary', size: 'big', icon: 'chev_right', onClick: () => this.go('class') })
            : button('Legacy shop', { variant: 'primary', size: 'big', icon: 'chev_right', onClick: () => this.go('shop') }),
      ),
    );
    return h('div.mu-menu-single', null, win);
  }

  /** One of the two ways to begin, as a card to pick. */
  private startCard(kind: 'birth' | 'lord' | 'hero'): HTMLElement {
    const sel = this.startKind === kind;
    const lord = kind === 'lord';
    if (kind === 'hero') {
      const card = h('div.mu-card.click.mu-tier.mu-start', { class: sel ? 'sel' : '', role: 'radio', 'aria-checked': String(sel), tabindex: '0', 'data-start': kind },
        h('div.mu-tier-top', null,
          h('span.mu-tier-ico', null, icon('swords', 24)),
          h('div', null, h('h4', null, 'Live as a hero'), h('div.mu-dim.mu-ital.mu-small', null, 'One knight, archer or thief, sworn to a lord'))),
        h('p.mu-small.mu-ink2.mu-start-text', null, 'A grown soldier in a lord\'s service. Take his missions, odd jobs and abbey tasks; find chests on the summits and relics under guard; rise from level 1 to 40 with gear of five rarities and a skill tree of three peaks. One life, no taking over others.'),
        sel ? h('span.mu-tier-check', null, icon('check', 16)) : null);
      const pick = (): void => { this.startKind = kind; this.go('difficulty'); };
      card.addEventListener('click', pick);
      card.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
      return card;
    }
    const card = h('div.mu-card.click.mu-tier.mu-start', { class: sel ? 'sel' : '', role: 'radio', 'aria-checked': String(sel), tabindex: '0', 'data-start': kind },
      h('div.mu-tier-top', null,
        h('span.mu-tier-ico', null, icon(lord ? 'castle' : 'home', 24)),
        h('div', null, h('h4', null, lord ? 'Start as a lord' : 'Be born into a family'), h('div.mu-dim.mu-ital.mu-small', null, lord ? 'A manor of your own from the first morning' : 'The birth lottery, and the Legacy shop'))),
      h('p.mu-small.mu-ink2.mu-start-text', null, lord
        ? 'A grown holder of a manor, ruling its fields, purse and men from the seat of government (U) from the first morning. The first day teaches the ruling; no Legacy ranks are spent.'
        : 'A random family of the period, most of them peasants, and a start at twelve. Your Legacy gold buys stat ranks for the birth.'),
      sel ? h('span.mu-tier-check', null, icon('check', 16)) : null);
    const pick = (): void => { this.startKind = kind; this.go('difficulty'); };
    card.addEventListener('click', pick);
    card.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
    return card;
  }

  // ---- run start: stat shop ----

  private shopView(): HTMLElement {
    const shop = this.shop;
    const diff = DIFFICULTIES.find((d) => d.id === this.difficulty)!;
    const refresh = (): void => this.go('shop');

    const rows = STATS.map((id) => {
      const info = STAT_INFO[id];
      const rank = shop.rank(id);
      const next = shop.nextPrice(id);
      const last = shop.lastPrice(id);
      const minus = button('', { icon: 'minus', size: 'small', class: 'icon', disabled: !shop.canRemove(id), tip: last !== null ? `Remove a rank (refunds ${thousands(last)})` : 'No ranks to remove',
        onClick: () => { shop.remove(id); refresh(); } });
      const plus = button('', { icon: 'plus', size: 'small', class: 'icon', variant: 'primary', disabled: !shop.canAdd(id),
        tip: next === null ? 'Fully upgraded' : shop.canAdd(id) ? `Buy a rank for ${thousands(next)} gold` : `Needs ${thousands(next)} gold`,
        onClick: () => { shop.add(id); refresh(); } });
      return h('div.mu-shop-row', null,
        h('span.mu-shop-ico', null, icon(STAT_ICON[id], 22)),
        h('div.mu-shop-name', null, h('b', null, info.name), h('span.mu-dim.mu-small', null, info.affects)),
        pips(rank, MAX_RANKS_PER_STAT, 'mu-shop-pips'),
        h('div.mu-shop-pot', { tip: `An average roll of ${SHOP_BASE_STAT} becomes ${shop.expectedPotential(id)}. The cap is 18.` },
          rank > 0 ? [h('span.mu-dim', null, `+${rank}`), icon('chev_right', 12, 'mu-dim'), h('b', null, String(shop.expectedPotential(id)))] : h('span.mu-dim', null, '—')),
        minus, plus,
        h('div.mu-shop-price.mu-num', null, next === null ? 'max' : `${thousands(next)}`, next === null ? null : icon('coin', 13)),
      );
    });

    const left = h('div.mu-shop-side', null,
      h('div.mu-gold-card', null,
        h('div.mu-gold-top', null, icon('coin', 24), h('span.mu-gold-num', null, thousands(shop.balance)), h('span.mu-dim', null, 'Legacy gold')),
        h('dl.mu-kv', null,
          h('dt', null, 'Spending'), h('dd', null, `${thousands(shop.spent())}`),
          h('dt', null, 'Left after'), h('dd.mu-bold', { class: shop.remaining() === shop.balance ? '' : 'mu-gold' }, `${thousands(shop.remaining())}`),
          h('dt', null, 'Difficulty'), h('dd', null, `${diff.name} (×${diff.gold})`),
        )),
      h('div.mu-prose.mu-small.mu-ink2', null,
        h('p', null, 'Gold you earned in earlier runs buys ',
          h('b', null, 'ranks'), ' in the six stats of your next character. Each rank raises that stat’s ',
          h('b', null, 'potential'), ' by one, never above the cap of 18; training then grows the stat toward it, and your children inherit it.'),
        h('p', null, 'Ranks are bought fresh for every run and are used up with it. Stats are rolled at birth around ten, so a rank on a lucky roll may be wasted at the cap.'),
      ),
    );

    const win = h('section.mu-win.xl', null, corners(),
      h('header.mu-win-head', null, h('span.mu-win-ico', null, icon('coin', 22)), h('h2', null, 'The Legacy Shop'), h('span.mu-win-sub', null, 'Spend gold on your next life')),
      h('div.mu-win-body', null,
        this.stepper(1),
        h('div.mu-shop', null, left, h('div.mu-shop-main', null, heading('Raise your potential', 'sparkle'), h('div.mu-shop-rows', null, rows))),
        this.error ? h('p.mu-bad.mu-bold', { style: { marginTop: '10px' } }, this.error) : null,
      ),
      h('footer.mu-win-foot', null,
        button('Back', { icon: 'chev_left', onClick: () => this.go('difficulty') }),
        button('Reset', { icon: 'refresh', disabled: shop.totalRanks() === 0, onClick: () => { shop.reset(); refresh(); } }),
        h('div.mu-grow'),
        h('span.mu-dim.mu-small', null, shop.totalRanks() > 0 ? `${shop.totalRanks()} ranks for ${thousands(shop.spent())} gold` : 'No ranks: you will be born as you are'),
        button(this.starting ? 'Making the world…' : 'Begin your life', {
          variant: 'primary', size: 'big', icon: 'play', disabled: this.starting,
          onClick: () => this.begin(),
        }),
      ),
    );
    return h('div.mu-menu-single', null, win);
  }

  // ---- run start: the hero's class ----

  private classView(): HTMLElement {
    const choose = (label: string, selected: boolean, action: () => void, tip: string, ico?: IconName) => {
      const btn = button(label, { variant: selected ? 'primary' : '', icon: ico, tip, onClick: () => {
        action();
        this.go('class');
      } });
      btn.setAttribute('aria-pressed', String(selected));
      btn.dataset.choice = label;
      return btn;
    };
    const cards = CLASSES.map(c => {
      const moves = pathsOf(c.id).map(p => `${p.name} · ${p.blurb}`).join('\n');
      const card = choose(c.name, c.id === this.heroClass, () => { this.heroClass = c.id; }, c.blurb + '\n' + moves);
      card.classList.add('mu-class');
      card.dataset.class = c.id;
      card.dataset.choice = 'class-' + c.id;
      if (c.id === this.heroClass) card.append(icon('check', 19));
      return card;
    });
    const name = CLASSES.find(c => c.id === this.heroClass)?.name ?? 'Knight';
    const win = h('section.mu-win.xl.mu-creation', null,
      h('header.mu-win-head', null, h('h2', null, 'Choose your hero')),
      h('div.mu-win-body', null,
        h('div.mu-portraits', { role: 'group', 'aria-label': 'Class' }, cards),
        h('div.mu-choice', null, h('h3', null, 'Difficulty'),
          h('div', { role: 'group', 'aria-label': 'Difficulty' }, DIFFICULTIES.map(d =>
            choose(d.name, d.id === this.difficulty, () => { this.difficulty = d.id; }, d.changes.join(' · '), TIER_ICON[d.id])))),
        h('div.mu-choice', null, h('h3', null, 'Campaign'),
          h('div', { role: 'group', 'aria-label': 'Campaign' },
            choose('Story', this.story, () => { this.story = true; }, 'From Spear to Crown · 39 chapters, from the yard to the crown, and 31 side quests', 'book'),
            choose('Open World', !this.story, () => { this.story = false; }, 'Missions, troubles and wars without the main story', 'map'))),
        this.error ? h('p.mu-bad.mu-bold', { role: 'alert' }, this.error) : null),
      h('footer.mu-win-foot', null,
        button('Back', { icon: 'chev_left', onClick: () => this.go('main') }),
        h('div.mu-grow'),
        button(this.starting ? 'Making the world…' : `Begin as ${/^[aeiou]/i.test(name) ? 'an' : 'a'} ${name.toLowerCase()}`, {
          variant: 'primary', size: 'big', icon: 'play', disabled: this.starting, onClick: () => this.begin(),
        })));
    return h('div.mu-menu-single', null, win);
  }

  private begin(): void {
    if (this.starting) return;
    this.starting = true;
    this.error = '';
    this.go(this.view === 'difficulty' ? 'difficulty' : this.view === 'class' ? 'class' : 'shop');
    const lord = this.startKind === 'lord' || this.startKind === 'hero';
    void this.deps.startRun({ difficulty: this.difficulty, statUpgrades: lord ? {} : this.shop.selection(), start: this.startKind, heroClass: this.startKind === 'hero' ? this.heroClass : undefined, story: this.startKind === 'hero' ? this.story : undefined }).catch((err: unknown) => {
      this.setError(`The world could not be made: ${err instanceof Error ? err.message : String(err)}`);
    });
  }
}
