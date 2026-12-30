// CONTRACT (wave 2) — the player controller: possession of a character, movement, stamina,
// mounting, interaction and map travel. Implemented by src/player/** (`installPlayer`). Pure logic:
// input arrives as an InputState captured by the app (src/app/input.ts, DOM); no three.js here.
import type { P2 } from '../core/math';
import type { InteractCandidate } from '../agents/types';
import type { LabelTone } from '../core/view';
import type { ActionOption, ActionOutcome, TargetRef } from '../sim/actions';
import type { PersonId } from '../sim/state';

/**
 * Who handles which key (SPEC §22). `input` keys are read by the input layer (src/app/input.ts,
 * owned with the player controller) and ignored while `ui.capturesInput()`; `ui` keys are handled
 * by the UI's own listener. Mouse (clarity pass, CLARITY §5): a free cursor — hover shows what a click does,
 * LMB walks to the thing and acts, hold RMB and drag to turn the camera (pointer lock only while held),
 * wheel = zoom (far out = map). With the weapon drawn (G, or a fight) the mouse looks: LMB attack, RMB block/aim.
 */
export const KEYMAP = {
  input: {
    forward: 'KeyW', back: 'KeyS', left: 'KeyA', right: 'KeyD', /** Held with a direction (either Shift does the same: inputLogic.ts). */ sprint: 'KeyR',
    interact: 'KeyE', mount: 'KeyF', /** Whistle for your horse: one press. */ whistle: 'KeyX', dodge: 'Space', speed1: 'Digit1', speed2: 'Digit2', speed3: 'Digit3', pause: 'KeyP',
    /** Stop the timed action in progress (added by the player module; moving also cancels). */
    cancel: 'KeyQ',
    /** Clarity pass: draw / sheathe your weapon (combat mouse-look while drawn). */
    weapon: 'KeyG',
    /** Fighting from the keyboard alone, while the weapon is drawn: strike (hold for a heavy blow, or to draw a bow), guard. */
    strike: 'KeyJ', guard: 'KeyK',
  },
  /** Hero pass (docs/HERO.md): the class skill (Q, with the weapon out or in a fight) and the peak skill (V). They share their
   *  keys on purpose with cancel (Q: only a timed action listens) and live-as (V: a hero run lives as no one else, ui.ts). */
  hero: {
    skill1: 'KeyQ', skill2: 'KeyV',
    /** Weapons, healing and food at a touch (ui/hud/quick.ts); in a run without a hero it is the character sheet. */
    quick: 'Tab',
    /** The saddlebags, beside his horse (ui/panels/saddle.ts); in a run without a hero it is builder mode. */
    saddle: 'KeyB',
    /** Pitches his tent, or takes it down (sim/wilds/tents.ts); in a run without a hero it is the House's techniques. */
    tent: 'KeyT',
  },
  ui: {
    menu: 'Escape', character: 'Tab', inventory: 'KeyI', ledger: 'KeyJ', map: 'KeyM', command: 'KeyC',
    family: 'KeyH', chronicle: 'KeyL', rest: 'KeyZ',
    /** Wave 4 (UI): realm and politics, House techniques, the requests journal, wounds, help and controls. */
    politics: 'KeyK', techs: 'KeyT', requests: 'F2', help: 'F1',
    /** Clarity pass: the journal (objectives, today, people you know) and the "What now?" card. */
    journal: 'KeyO', whatNow: 'KeyY',
    /** Opens and closes the task card: what is asked, how, and where. */
    task: 'Digit0',
    /** Civilization pass (docs/CIV.md §2, §5, §6): builder mode, ruler mode (seat of government), live as the person under the
     *  cursor or in front of you. B used to open the wounds page: wounds are now a tab of the character sheet (Tab) and the
     *  HUD's wound mark. */
    builder: 'KeyB', ruler: 'KeyU', liveAs: 'KeyV',
    /** H1: "Go to…" — skip the walk to a place of your lands (the semicolon: every letter is taken). */
    goto: 'Semicolon',
    /** Overhaul: "Send for…" — goods and folk from afar, your people held by others (the apostrophe, beside the semicolon). */
    imports: 'Quote',
  },
  /** Civilization pass (CIV §9): in battle, select troop groups (all / foot / archers / horse) and toggle the tactical view
   *  (C, which opens the command panel outside battle). Handled by the battle HUD through the UI's hotkey hook. */
  battle: {
    all: 'Digit4', foot: 'Digit5', archers: 'Digit6', horse: 'Digit7', tactical: 'KeyC',
  },
} as const;

/** Holding the interact key this long opens the action wheel (UiRequest { panel: 'actions' }). */
export const INTERACT_HOLD_SECONDS = 0.35;

/** One frame of player intent, already mapped from keys/mouse/gamepad by the input layer. */
export interface InputState {
  /** Movement intent relative to the camera: +forward / +right, each −1..1. */
  forward: number;
  right: number;
  /** Camera yaw (radians, 0 faces +z) — movement is relative to it. */
  cameraYaw: number;
  sprint: boolean;
  /** Slow walk. No key asks for it (X did, until the owner's pass of Dec 2026). */
  walk: boolean;
  // edge-triggered this frame
  interact: boolean;
  /** Seconds the interact key has been held (≥ 0.35 opens the action wheel in the UI). */
  interactHeld: number;
  mount: boolean;
  dodge: boolean;
  cancel: boolean;
  /** First person: the body faces where the camera looks (strafing and backing up keep it so) instead of turning to the way it walks. */
  faceCamera?: boolean;
  /** The view is being turned by keys (−1 left … +1 right): standing still, the body turns on the spot with it. */
  turn?: number;
  /** Clarity pass, edge-triggered: draw / sheathe the weapon (G). */
  weapon?: boolean;
  /** Hero pass, edge-triggered: the class skill (1) or the peak skill (2). */
  skill?: 1 | 2;
  // held
  attack: boolean;
  block: boolean;
  /** The camera's ray (world coordinates, `d*` a unit vector): bows are aimed along it (wave 3 combat). */
  aim?: { x: number; y: number; z: number; dx: number; dy: number; dz: number } | null;
}

export const EMPTY_INPUT: Readonly<InputState> = {
  forward: 0, right: 0, cameraYaw: 0, sprint: false, walk: false,
  interact: false, interactHeld: 0, mount: false, dodge: false, cancel: false, attack: false, block: false,
};

export type EncounterKind = 'bandits' | 'patrol' | 'travellers' | 'merchant' | 'pilgrims' | 'wolves' | 'army' | 'messenger';

export interface TravelState {
  phase: 'travelling' | 'encounter' | 'arrived';
  from: number;
  to: number;
  route: P2[];
  /** 0..1 along the route. */
  progress: number;
  /** Calendar days left at travel speed. */
  daysLeft: number;
  encounter?: {
    kind: EncounterKind;
    label: string;
    hostile: boolean;
    /** What happens, in a sentence or two (shown above the choices). */
    text?: string;
    /** What the player can do: `perform(choice)` resolves the encounter (also listed by `options()` while it is open). */
    choices?: ActionOption[];
  };
}

export interface PlayerHud {
  personId: PersonId;
  name: string;
  age: number;
  hp: number;
  maxHp: number;
  stamina: number;
  maxStamina: number;
  /** Needs 0..1 (1 = satisfied). */
  hunger: number;
  rest: number;
  warmth: number;
  mood: number;
  /** Thirst 0..1 (1 = slaked); absent from older HUD sources. */
  thirst?: number;
  /** The swing into the saddle being played: how far it is (0..1) and the gold band (mountTry.ts); null otherwise. */
  mountTry?: { p: number; lo: number; hi: number } | null;
  money: number;
  carried: number;
  capacity: number;
  mounted: boolean;
  /** Interact prompt for what the player faces ("E  Reap · strip of barley"). */
  prompt: { label: string; targetLabel: string; enabled: boolean; reason?: string; /** The key that does it, when it is not the interact key (F for the horse). */ key?: string } | null;
  /**
   * The timed action in progress. Civilization pass: a bout with visible steps (`ActionOption.steps`) says which one it is in — the
   * action bar shows its label and the sound model plays its `sfx` cue once when `index` changes.
   */
  action: { label: string; progress: number; seconds: number; id?: string; anim?: string; step?: { index: number; count: number; label: string; sfx?: string } } | null;
  travel: TravelState | null;
  /** A hostile is within the fast-speed refusal radius. */
  danger: boolean;
  // ---- additive (player module) ----
  /** In deep water: the breath held, 1 (full) … 0; absent on dry land. */
  breath?: number;
  /** Out of breath: the player can only walk until stamina recovers. */
  exhausted?: boolean;
  /** Current ground speed (m/s). */
  speed?: number;
  /** 'walk' | 'run' | 'sprint' | 'trot' | 'gallop' | 'sit' | 'idle' … for a small gait indicator. */
  gait?: string;
  /** The person being followed (walking after them), if any. */
  following?: string | null;
  /** What the body is doing in a fight (wave 4: the HUD's reticle, hit flash and "you are down" state); absent without the combat module. */
  combat?: PlayerCombatHud;
  // ---- clarity pass ----
  /** The weapon is drawn (G, or a fight began): the mouse looks and the buttons strike/guard. */
  drawn?: boolean;
  /** Click-to-act in progress: where the body is walking to and what it will do there. */
  going?: { label: string; action: string | null; x: number; z: number; far?: boolean } | null;
  // ---- civilization pass ----
  /** What binds the body (captivity, an escort): the HUD says "Bound and led to the gaol of Dromore". */
  restraint?: Restraint | null;
  /** The horse has been whistled for (X) and is coming: seconds until she is here. The HUD shows it. */
  horseCall?: { eta: number } | null;
}

/** The fighting state the HUD shows. */
export interface PlayerCombatHud {
  /** Weapon out: in a fight or just after one. */
  engaged: boolean;
  /** Which bow-or-blade stance the body is in. */
  state: 'ready' | 'attack' | 'guard' | 'draw' | 'aim' | 'shoot' | 'reload' | 'roll' | 'hit' | 'stagger' | 'down';
  /** A bow or crossbow is the weapon in hand (the reticle is shown). */
  ranged: boolean;
  /** Counts up while a blow lands or a hit is taken (so the HUD can flash on each). */
  hitSeq: number;
  /** The duel's reading: the guard's line, the line of the blow coming, the riposte window (s), breath 0..1. */
  guardLine?: string | null;
  threat?: string | null;
  riposte?: number;
  breath?: number;
  /** The chain of blows: the place of the blow in a combo (1..3, 3 the finisher), 0 when no chain is open. */
  combo?: number;
  /** What is left of the shield on his arm and of the one he is facing (0..1); null = none. */
  shield?: number | null;
  foeShield?: number | null;
  /** The named move under way, what the chain can go on to with a click (L) or a held blow (H), how far a held blow is drawn (1 = not). */
  move?: string | null;
  next?: readonly { press: 'L' | 'H'; name: string }[] | null;
  power?: number;
}

export interface Result { ok: boolean; reason?: string }

export interface PlayerApi {
  /** Latest input (call every frame before sim.step; consumed in the sim's sub-steps). */
  setInput(input: InputState): void;
  hud(): PlayerHud | null;
  /** The interaction target in front of the player, or null. */
  target(): InteractCandidate | null;
  /** Additive (docs/INTERIORS.md §Sitting): sits him down on a seat; `cup` = seconds of the cup before him. */
  sitAt?(s: { x: number; y: number; z: number; yaw: number; h: number }): boolean;
  cup?: number;
  /** All options on the current target (action wheel), enabled first. */
  options(): ActionOption[];
  perform(option: ActionOption): ActionOutcome;
  cancelAction(): void;
  /** Start a conversation with a person (UI shortcut; same as the "Talk" action). */
  talkTo(person: PersonId): Result;

  // map travel (SPEC §2): follow roads at travel speed until arrival or an encounter
  travelTo(settlement: number): Result;
  cancelTravel(): void;
  travel(): TravelState | null;

  /** Player body in the world (camera follow), or null while dead / choosing a successor. */
  /** Additive (docs/INTERIORS.md §Ladders): up the ladder at hand inside a building, or down it from its head; false when there is none. */
  climb?(): boolean;
  body(): { x: number; y: number; z: number; yaw: number; walk?: boolean; sitting?: boolean; /** On the rungs of a ladder inside a building. */ climbing?: boolean; /** In deep water (player/swim.ts). */ swim?: { dive: boolean; air: number; surface: number; deep: number; t: number } | null } | null;
  /** Put the body somewhere (after switching character, debug). With `walkY`, on the wall-walk floor at about that height (a ladder's top, the stairs). */
  placeAt(x: number, z: number, yaw?: number, walkY?: number): void;

  // ---- additive (player module); all optional so UI mocks and tests need not implement them ----
  /** Is he in the saddle, and how fast is he going (m/s)? Those who would stop him on the road want to know. */
  pace?(): { mounted: boolean; speed: number };
  /** He has chosen to be off rather than fight: his weapon stays where it is while he makes ground (until he strikes, guards or stops). */
  breakAway?(): void;
  /** Every frame after `sim.step` and before the renderer: smooths the draw position between 20 Hz steps, advances animation clocks. */
  frame?(dt: number): void;
  /** Where the map camera should be centred while the player module drives it (travel, character switch), else null. */
  mapFocus?(): { x: number; z: number; altitude?: number } | null;
  /** Writes the body's position into the saved run now (call before `sim.flush()` on quit / page hide). */
  persist?(): void;
  /** Resolves the open road encounter with one of `travel().encounter.choices` (same as `perform(choice)`). */
  chooseEncounter?(choiceId: string): ActionOutcome;
  /** Mount / dismount the household's horse (F key). */
  mountHorse?(): Result;
  dismount?(): Result;
  mounted?(): boolean;
  // ---- clarity pass (optional so UI mocks and old tests need not implement them) ----
  /** Click-to-act: walk to the target along the navigation paths and do its default action there. Any movement key cancels. */
  goTo?(order: GoOrder): Result;
  cancelGoTo?(): void;
  /** Weapon drawn? (G toggles; a fight draws it by itself; sheathing returns the free cursor.) */
  drawn?(): boolean;
  setDrawn?(on: boolean): void;
  /** Something out of the pouch: he eats, drinks or binds a wound, once through, walking or riding on meanwhile. False = his hands are not free. */
  gesture?(kind: 'eat' | 'drink' | 'bind'): boolean;
  /** Marks on the ground towards the followed task (Settings → Interface); on unless switched off. */
  setLeading?(on: boolean): void;
  /** The mouse over the world (client pixels), ~10 Hz while the cursor is free. */
  pointerMove?(x: number, y: number): void;
  /** The left button with the weapon sheathed: it is drawn for the blow, and goes back by itself when things are quiet. Not in the middle of a job. */
  drawToStrike?(): void;
  /** The cursor left the view, or the mouse took over the camera. */
  pointerLeave?(): void;
  /** What is under the cursor now (a stable object, mutated in place), or null. */
  hover?(): HoverInfo | null;
  // ---- civilization pass (optional; docs/CIV.md §4, §9) ----
  /** Bind the player (captivity, an escort): while set, movement input is ignored and the body is moved by the restraint
   *  (led behind a person at their pace, held at a spot, escorted towards a point). null frees them. */
  restrain?(r: Restraint | null): void;
  restraint?(): Restraint | null;
  /** Whistle for your horse (X): it comes to you at a trot from where it is stabled or was left. */
  callHorse?(): Result;
  /** "Run there" on the map: run by the roads to your own mark, else to the task you follow; again to stop. */
  runToMark?(): Result;
  /** Test and dev hooks (the dev overlay, screenshots, unit tests). */
  debug?: PlayerDebug;
}

/** Civilization pass (CIV §4): what holds the player. `reason` is shown in the HUD ("Bound and led to the gaol of Dromore"). */
export type Restraint =
  | { kind: 'led'; by: PersonId; reason: string }
  | { kind: 'held'; x: number; z: number; building: number; reason: string }
  | { kind: 'escorted'; by: PersonId; toX: number; toZ: number; reason: string }
  /** Sitting on something that goes (the box of a carriage): where the seat is now, or null when it is gone. He may look about him. */
  | { kind: 'carried'; at: () => { x: number; y: number; z: number; yaw: number; speed: number } | null; reason: string };

// ---------------------------------------------------------------------------------------------
// Clarity pass: the mouse (CLARITY §5). A free cursor shows what is under it and what a click does; a click walks
// there along the navigation paths and acts. The renderer is reached through a tiny port so this stays three-free.
// ---------------------------------------------------------------------------------------------

/** What a cursor over the world looks like: a system cursor image per kind (src/ui/core/cursors.ts). */
export type CursorKind = 'default' | 'walk' | 'talk' | 'work' | 'trade' | 'enter' | 'attack' | 'use';

/** What the 3D view may outline while the mouse is over it (renderer `setHover`, which takes the sim's TargetRef kinds: others are ignored). */
export interface HoverMark {
  kind: 'building' | 'strip' | 'parcel' | 'scatter' | 'item' | 'person' | 'animal';
  id: number;
  /** World position of the thing (trees and rocks: their trunk). */
  x?: number;
  z?: number;
}

/** A ray through the camera, world coordinates; `d*` is a unit vector. */
export interface PickRay { x: number; y: number; z: number; dx: number; dy: number; dz: number }

/** The renderer as the pointer sees it (src/app/session.ts builds it from the real one). Screen positions are client pixels. */
export interface PickPort {
  pick(x: number, y: number): { type: 'character' | 'animal' | 'building' | 'ground' | 'none'; id?: number; point?: { x: number; y: number; z: number } };
  ray(x: number, y: number): PickRay | null;
  /** Outline this thing in the 3D view (null clears it). Optional: the renderer may not support it. */
  setHover?(target: HoverMark | null): void;
}

/** What the cursor is over and what a click will do (shown as a tooltip card, drives the cursor image). */
export interface HoverInfo {
  target: TargetRef;
  /** "Your family's east strip", "Wat Smith". */
  label: string;
  /** Second line: "barley, ripe", "your father · farmer". */
  sublabel: string;
  tone?: LabelTone;
  /** The default action's label ("Reap"), or null when a click only walks there (or nothing can be done). */
  action: string | null;
  /** "+3 sheaves · Farming" for the default action, or why it cannot be done. */
  preview: string;
  enabled: boolean;
  /** Category of the default action, for the icon. */
  category: string;
  cursor: CursorKind;
  /** Metres from the body to the thing. */
  distance: number;
  /** Pointer position (client pixels) at the last update. */
  x: number;
  y: number;
  /** Bumps whenever any of the above changes. */
  version: number;
}

/** A click-to-act order: walk to the target (following the navigation paths) and do something there. */
export interface GoOrder {
  target: TargetRef;
  /** The clicked spot (strips and common land: stand there; people and animals: where they were). */
  x: number;
  z: number;
  label: string;
  /** Id of one of the options listed for the target; default: the best enabled one on arrival. */
  optionId?: string;
  /** Any distance (the map's marker): along the roads, at a run, until you get there, take a step of your own or draw steel. */
  far?: boolean;
}

export interface PlayerDebug {
  /** Starts an encounter of this kind on the spot (map travel must be under way, or it is started at street level). */
  forceEncounter(kind: EncounterKind): void;
  /** Rides a horse with this coat without needing an owned animal nearby. */
  forceMount(coat?: number): void;
  /** Stamina set directly (0..max). */
  setStamina(value: number): void;
  /** Stand still and let the world carry on: the number of body steps run so far. */
  steps(): number;
}
