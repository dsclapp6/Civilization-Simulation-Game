// What can be opened: the simulation's UiRequests plus the panels only the UI itself knows about
// (character sheet, inventory, pause menu, death screen…). The gallery and the key handler use these too.
import type { UiRequest } from '../../sim/actions';
import type { SimEvents } from '../../sim/events';

export interface ConfirmOptions {
  title: string;
  text: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel?: () => void;
}

export type FamilyTab = 'tree' | 'household' | 'house';
export type JournalTab = 'objectives' | 'today' | 'people' | 'places';
export type LedgerTab = 'holdings' | 'household' | 'obligations' | 'property' | 'ledger' | 'authority';

/** The character sheet's pages (civilization pass: wounds moved here from their own page). */
export type CharacterTab = 'sheet' | 'wounds';

export type InternalRequest =
  | { panel: 'character'; tab?: CharacterTab }
  | { panel: 'inventory' }
  | { panel: 'family'; tab?: FamilyTab }
  | { panel: 'ledger'; tab?: LedgerTab; settlement?: number }
  | { panel: 'chronicle' }
  | { panel: 'pause' }
  | { panel: 'settings' }
  | { panel: 'birth' }
  | { panel: 'death' }
  | { panel: 'gameover'; summary?: SimEvents['gameOver'] }
  | { panel: 'encounter' }
  | { panel: 'help'; tab?: 'controls' | 'basics' | 'combat' | 'realm' }
  /** Clarity pass: the journal (objectives, today, people you know, places), the day summary card and the scene-setting intro. */
  | { panel: 'journal'; tab?: JournalTab }
  | { panel: 'daysummary'; day?: number }
  | { panel: 'intro' }
  /** The camera tour; `stop` shows only that stop (0 = home, 1 = strip, 2 = church) and holds it (tools and tests). */
  | { panel: 'tour'; stop?: number }
  | { panel: 'confirm'; options: ConfirmOptions };

export type PanelRequest = UiRequest | InternalRequest;

/** Which module a dock button needs: it is hidden while the module is not installed in this run. */
export type DockNeeds = 'politics' | 'military' | 'advancement' | 'happenings' | 'combat' | 'construction' | 'realm' | 'imports' | 'hero';

export interface DockEntry {
  id: string;
  label: string;
  key: string;
  /** The panel id the stack knows it by (for the pressed look and toggling). */
  panelId: string;
  request: PanelRequest;
  needs?: DockNeeds;
  /** 'realm' entries sit after a divider. */
  group: 'core' | 'realm';
  /** Owner's pass (Dec 2026): the few buttons the bar always shows (build, rule, bag, map, journal); the rest fold behind *More*. */
  primary?: boolean;
  /** One of the four pages a hero run keeps on the bar (the others are in the pause menu, under "More pages"). */
  heroBar?: boolean;
  /** One or two words for it, where a whole sentence does not fit. */
  short?: string;
  /** Hero pass (docs/HERO.md): hidden in a hero run (the knight builds, rules and lives as no one but himself). */
  notHero?: boolean;
}

/** The hotkey-toggled panels, in the order of the HUD dock: the book of the self, then the realm. */
export const DOCK_ENTRIES: readonly DockEntry[] = [
  // what is always on the bar first (a hero run shows only its `heroBar` buttons); the rest folds behind *More*
  { id: 'hero', label: 'Hero: level, gear, skills, upgrades and tasks', key: 'U', panelId: 'hero', request: { panel: 'ext', name: 'hero' }, needs: 'hero', group: 'core', primary: true, short: 'Hero', heroBar: true },
  { id: 'builder', label: 'Build: raise, upgrade or repair buildings and set the people of the place to work', key: 'B', panelId: 'builder', request: { panel: 'ext', name: 'builder' }, needs: 'construction', group: 'core', primary: true, notHero: true },
  { id: 'ruler', label: 'Rule: fields, labour, research, men and trade', key: 'U', panelId: 'ruler', request: { panel: 'ext', name: 'ruler' }, needs: 'realm', group: 'core', primary: true, notHero: true },
  { id: 'inventory', label: 'Inventory', key: 'I', panelId: 'inventory', request: { panel: 'inventory' }, group: 'core', short: 'Bag', primary: true, heroBar: true },
  { id: 'map', label: 'Map', key: 'M', panelId: 'map', request: { panel: 'map' }, group: 'core', primary: true, short: 'Map', heroBar: true },
  { id: 'journal', label: 'Journal: tasks, the day, people, places', key: 'O', panelId: 'journal', request: { panel: 'journal' }, group: 'core', primary: true, short: 'Story', heroBar: true },
  { id: 'people', label: 'People: live as anyone of your town', key: 'V', panelId: 'liveAs', request: { panel: 'ext', name: 'liveAs' }, group: 'core', notHero: true },
  { id: 'army', label: 'War: your men, and an attack on a place', key: 'C', panelId: 'army', request: { panel: 'ext', name: 'army' }, needs: 'military', group: 'core', short: 'War' },
  { id: 'character', label: 'Character', key: 'Tab', panelId: 'character', request: { panel: 'character' }, group: 'core', short: 'Character and wounds' },
  { id: 'family', label: 'Family & House', key: 'H', panelId: 'family', request: { panel: 'family' }, group: 'core', short: 'Family and House' },
  { id: 'ledger', label: 'Ledger', key: 'J', panelId: 'ledger', request: { panel: 'ledger' }, group: 'core', short: 'Ledger' },
  { id: 'chronicle', label: 'Chronicle', key: 'L', panelId: 'chronicle', request: { panel: 'chronicle' }, group: 'core', short: 'Chronicle' },
  { id: 'rest', label: 'Rest', key: 'Z', panelId: 'rest', request: { panel: 'rest' }, group: 'core', short: 'Rest' },
  { id: 'goto', label: 'Go to…: skip the walk to a place of your lands', key: ';', panelId: 'goto', request: { panel: 'ext', name: 'goto' }, group: 'core', notHero: true },
  { id: 'imports', label: 'Send for…: goods and folk from afar, and your people held by others', key: "'", panelId: 'imports', request: { panel: 'ext', name: 'imports' }, needs: 'imports', group: 'core', notHero: true },
  { id: 'requests', label: 'Requests and news', key: 'F2', panelId: 'requests', request: { panel: 'ext', name: 'requests' }, needs: 'happenings', group: 'realm', short: 'Requests and news' },
  { id: 'techs', label: 'House techniques', key: 'T', panelId: 'techs', request: { panel: 'ext', name: 'techs' }, needs: 'advancement', group: 'realm', short: 'Techniques' },
  { id: 'politics', label: 'Realm and politics', key: 'K', panelId: 'politics', request: { panel: 'ext', name: 'politics' }, needs: 'politics', group: 'realm', short: 'Realm and politics' },
];

/** The panel a hotkey toggles. `C` is the army when the military module is there, else the household page. */
export function panelForKey(key: string, has: (needs: DockNeeds) => boolean): { request: PanelRequest; panelId: string } | null {
  switch (key) {
    case 'character': case 'inventory': case 'family': case 'chronicle': case 'rest': return { request: { panel: key }, panelId: key };
    // the wounds are a page of the character sheet since the civilization pass
    case 'wounds': return { request: { panel: 'character', tab: 'wounds' }, panelId: 'character' };
    case 'ledger': return { request: { panel: 'ledger' }, panelId: 'ledger' };
    case 'map': return { request: { panel: 'map' }, panelId: 'map' };
    case 'command': return has('military') ? { request: { panel: 'ext', name: 'army' }, panelId: 'army' } : { request: { panel: 'ledger', tab: 'household' }, panelId: 'ledger' };
    case 'politics': case 'techs': case 'requests': {
      const e = DOCK_ENTRIES.find((d) => d.id === key);
      return e && (!e.needs || has(e.needs)) ? { request: e.request, panelId: e.panelId } : null;
    }
    case 'help': return { request: { panel: 'help' }, panelId: 'help' };
    case 'journal': return { request: { panel: 'journal' }, panelId: 'journal' };
    // civilization pass (wave B registers these ext panels: src/ui/builder, src/ui/ruler, the live-as flow)
    case 'builder': return { request: { panel: 'ext', name: 'builder' }, panelId: 'builder' };
    case 'ruler': return { request: { panel: 'ext', name: 'ruler' }, panelId: 'ruler' };
    case 'goto': return { request: { panel: 'ext', name: 'goto' }, panelId: 'goto' };
    case 'imports': return { request: { panel: 'ext', name: 'imports' }, panelId: 'imports' };
    case 'liveAs': return { request: { panel: 'ext', name: 'liveAs' }, panelId: 'liveAs' };
    default: return null;
  }
}
