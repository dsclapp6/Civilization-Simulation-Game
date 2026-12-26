// The DOM input layer (the one place in the player/app side that touches events): keyboard, the mouse, the wheel.
//
// The mouse looks (first person is the default view): the pointer is locked and moving the mouse turns the view, no button
// held. The browser needs a click to hand over the pointer, so the first click in the game takes it (and never acts).
// Left Alt / Option frees the cursor to point and click at the world and the HUD; again takes the mouse back. Esc frees it
// too, and never opens the menu for that press. A page opening frees it; closing the page takes it back if it was looking.
// With the cursor free the camera stays still. LMB strikes (weapon drawn) or acts on what is under the crosshair; RMB guards.
//
// The pure parts (which button does what) are in inputLogic.ts; this file records what happened and ignores
// everything while the UI holds the focus (`ui.capturesInput()`).
import type { GameRenderer } from '../render/types';
import { EMPTY_INPUT, KEYMAP, type InputState } from '../player/types';
import { canon } from '../player/keybinds';
import type { Speed } from '../core/time';
import { InputMapper, MouseModes, WheelGesture, effectiveButton, escapeFor, mouseLook, scrollsByItself, wheelPixels, type LookState, type MouseCtx } from './inputLogic';

export interface InputHost {
  /** A panel or menu has the focus: movement and the camera must not react. */
  captured(): boolean;
  /** The game is on screen (not a menu or loading screen). */
  inGame(): boolean;
  renderer(): GameRenderer | null;
  settings(): { mouseSensitivity: number; invertY: boolean; keysTurn?: boolean };
  /** The wheel settled on a view (0 = first person, else the third-person distance): remember it. */
  rememberView?(distance: number): void;
  /** The journey is under way: the camera follows the party, the player cannot walk. */
  travelling(): boolean;
  openWheel(): void;
  setSpeed(speed: Speed): void;
  togglePause(): void;
  /** The weapon is drawn (G, or a fight began). */
  drawn(): boolean;
  /** A bow or a crossbow is up: the arrow keys point it, slowly. */
  aiming?(): boolean;
  /** A hero run: few keys. The clock is not hurried or stopped by keys, and walking off is what stops a job of work. */
  simple?(): boolean;
  /** Civilization pass: the player is riding. */
  mounted?(): boolean;
  /** How fast the player is going (m/s), for how wide the keys steer. */
  pace?(): number;
  /** X, the whistle: send for the player's horse (`PlayerApi.callHorse`). */
  callHorse?(): void;
  /** R: run to the mark (`PlayerApi.runToMark`). */
  autorun?(): void;
  /** G: draw or put away the weapon. */
  toggleWeapon(): void;
  /** The free cursor is over the world at this client position, or has left it. */
  pointerMove(x: number, y: number): void;
  pointerLeave(): void;
  /** The left button with the weapon in its sheath: draw it for a blow (not in the middle of a piece of work). */
  drawToStrike(): void;
  /** The CSS cursor the thing under the pointer asks for ('' = the plain arrow). */
  cursor(): string;
}

const TYPING = new Set(['INPUT', 'TEXTAREA', 'SELECT']);
const GAME_KEYS = new Set(['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab']);
const MOVE_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight']);
/**
 * Steering by keys (radians a second). The rate is eased in and out, so a tap nudges the heading, a hold sweeps it round and letting
 * go glides to a stop; the faster the pace, the wider the curve (on foot and in the saddle).
 */
const TURN_EASE_IN = 7;
const TURN_EASE_OUT = 11;
export function turnRate(speed: number, mounted: boolean): number {
  return mounted ? Math.max(1.05, 2.5 - speed * 0.09) : Math.max(1.75, 2.7 - speed * 0.12);
}

export class InputLayer {
  private readonly down = new Set<string>();
  /** Movement keys under his fingers, a window open or not: a card answered with W (robbers) closes with W still held, and he goes. */
  private readonly fingers = new Set<string>();
  private readonly pressed = new Set<string>();
  private readonly released = new Set<string>();
  private readonly mapper = new InputMapper();
  private readonly modes = new MouseModes();
  private readonly cleanups: Array<() => void> = [];
  /** The map is open and the left button is dragging it. */
  private mapDragging = false;
  private locked = false;
  private weReleasedLock = false;
  /** The wheel moved the view: when it was (performance.now ms) and the last view saved. */
  private viewDirty = 0;
  private viewSaved = NaN;
  private unlockedAt = -1e9;
  private lockLostAt = -1e9;
  private lastLockTry = -1e9;
  private lastCursor = '';
  /** How fast the keys are turning the view now (rad/s, positive right), eased toward what they ask. */
  private turnVel = 0;
  /** What the keys turned the view by this frame (radians of yaw): the way of walking turns with it (game.ts). */
  turned = 0;
  /** Where the cursor last was (client pixels) and whether that is the 3D view rather than an interface plate. */
  private readonly ptr = { x: 0, y: 0, onView: false, seen: false };
  /** A window had the keys at the last frame. */
  private away = false;

  constructor(private readonly host: InputHost, private readonly surface: HTMLElement) {
    const on = <T extends Event>(target: EventTarget, type: string, fn: (e: T) => void, opts?: AddEventListenerOptions): void => {
      target.addEventListener(type, fn as EventListener, opts);
      this.cleanups.push(() => target.removeEventListener(type, fn as EventListener, opts));
    };
    on<KeyboardEvent>(window, 'keydown', (e) => this.onKeyDown(e));
    on<KeyboardEvent>(window, 'keyup', (e) => this.onKeyUp(e));
    on<Event>(window, 'blur', () => { this.fingers.clear(); this.clearHeld(); });
    on<Event>(document, 'visibilitychange', () => { if (document.hidden) { this.fingers.clear(); this.clearHeld(); } });
    on<MouseEvent>(surface, 'mousedown', (e) => this.onMouseDown(e));
    on<MouseEvent>(window, 'mouseup', (e) => this.onMouseUp(e));
    on<MouseEvent>(window, 'mousemove', (e) => this.onMouseMove(e));
    on<Event>(document.documentElement, 'mouseleave', () => { this.ptr.onView = false; });
    on<WheelEvent>(surface, 'wheel', (e) => this.onWheel(e), { passive: false });
    // nothing in the game scrolls the page, zooms it by pinch or swipes it back (a touchpad's two-finger gestures): a wheel that
    // is not over a list that scrolls by itself is swallowed
    on<WheelEvent>(document, 'wheel', (e) => this.guardWheel(e), { passive: false });
    // a two-finger click, a ctrl-click or the context key never opens the browser's menu over the game (text fields keep theirs)
    on<Event>(document, 'contextmenu', (e) => this.guardContextMenu(e));
    on<Event>(document, 'pointerlockchange', () => this.onLockChange());
  }

  dispose(): void {
    for (const c of this.cleanups) c();
    this.cleanups.length = 0;
    if (document.pointerLockElement) document.exitPointerLock();
    this.surface.style.cursor = '';
  }

  get pointerLocked(): boolean { return this.locked; }

  /** 'look' (the mouse turns the view), 'wait' (a click will take it) or 'free' (the cursor is free to point and click). */
  get lookState(): LookState { return this.modes.state; }

  /** The hint's click: take the mouse back (for a click or key press, so the browser allows it). */
  takeMouse(): void {
    if (this.modes.state === 'free') this.modes.toggle(); else this.modes.state = 'wait';
    this.requestLock();
  }

  /**
   * Esc, as the interface asks for it: if the mouse is looking, Esc gives it back and that is all it does (true);
   * otherwise the interface closes its top page or shows the menu (false).
   */
  releaseLook(): boolean {
    const verdict = escapeFor({ locked: this.locked, msSinceLockLost: performance.now() - this.lockLostAt });
    if (verdict === 'ignore') return true;
    if (verdict === 'ui') return false;
    this.modes.toggle(); // look -> free
    this.exitLock();
    return true;
  }

  // ---------------------------------------------------------------------------------------- per frame

  /**
   * Called once per frame before the sim steps. Returns the input for the player controller (empty while
   * a panel has the focus or the party is on the road) and performs the app-level intents.
   */
  read(dt: number): InputState {
    const r = this.host.renderer();
    this.turned = 0;
    if (this.host.captured() || !this.host.inGame()) {
      this.modes.suspend();
      this.exitLock();
      this.clearHeld();
      this.away = true;
      this.host.pointerLeave();
      this.setCursor('');
      return EMPTY_INPUT;
    }
    // the window is gone, and the keys he holds to walk are held still
    if (this.away) { this.away = false; for (const c of this.fingers) this.down.add(c); }
    const mode = r ? r.getCameraMode() : 'follow';
    const mapView = mode === 'map' || this.host.travelling();
    // the pointer is ours only in the street view (inside a building too, the mouse keeps looking): not on the map or the road,
    // in builder mode or a cut-scene (mode 'free')
    this.keepLock(mapView || mode !== 'follow');
    if (this.viewDirty && performance.now() - this.viewDirty > 700 && r && mode === 'follow') {
      this.viewDirty = 0;
      const d = Math.round(r.getViewDistance() * 10) / 10;
      if (d !== this.viewSaved) { this.viewSaved = d; this.host.rememberView?.(d); }
    }

    const intent = this.mapper.map(
      { down: this.down, pressed: this.pressed, released: this.released },
      {
        cameraYaw: r ? r.getCameraYaw() : 0,
        // the buttons strike and guard only when the mouse is looking (never for the click that took it); with the
        // weapon drawn, J and K do the same from the keyboard alone. A tap of J pressed and let go between two frames
        // (a slow frame) still counts: held for this frame, let go the next, so the strike is not lost
        attack: ((this.locked || this.denied) && this.host.drawn() && (this.modes.attack || this.clicked)) || (this.host.drawn() && (this.down.has(KEYMAP.input.strike) || this.pressed.has(KEYMAP.input.strike))),
        block: ((this.locked || this.denied) && this.modes.block) || (this.host.drawn() && this.down.has(KEYMAP.input.guard)),
        aim: r && mode === 'follow' ? this.cameraRay(r) : null,
        riding: !!this.host.mounted?.(),
        simple: !!this.host.simple?.(),
        faceCamera: !!r && mode === 'follow' && r.inFirstPerson(),
        // A and D steer, whether or not the mouse is looking: forward and right together run a curve to the right, right alone
        // turns you where you stand. Only with steel out on foot do they step aside, to circle a foe (the view turns to the foe by
        // itself); a rider always steers. ← and → always turn. Settings → "A and D turn the view" switches it off.
        keysTurn: this.host.settings().keysTurn !== false && (!this.host.drawn() || !!this.host.mounted?.()),
      },
      dt,
    );
    // turning by keys, in the street view
    if (r && mode === 'follow' && !mapView) {
      const aiming = !!this.host.aiming?.();
      const want = intent.turn * turnRate(this.host.pace?.() ?? 0, !!this.host.mounted?.()) * (aiming ? 0.3 : 1);
      if (aiming) {
        // the point of the arrow up and down by the arrow keys (a touchpad often sleeps while a key is held)
        const lift = (this.down.has('ArrowDown') ? 1 : 0) - (this.down.has('ArrowUp') ? 1 : 0);
        if (lift) { r.orbit(0, lift * dt * 0.45); if (!this.down.has(KEYMAP.input.forward) && !this.down.has(KEYMAP.input.back)) intent.input.forward = 0; }
      }
      this.turnVel += (want - this.turnVel) * (1 - Math.exp(-dt * (want ? TURN_EASE_IN : TURN_EASE_OUT)));
      if (!want && Math.abs(this.turnVel) < 0.02) this.turnVel = 0;
      if (this.turnVel) {
        this.turned = -this.turnVel * dt;
        r.orbit(this.turned, 0);
        intent.input.cameraYaw = r.getCameraYaw();
        // while the turn glides out the body still comes round with the view
        intent.input.turn = this.turnVel;
      }
    } else this.turnVel = 0;
    if (intent.speed !== null) this.host.setSpeed(intent.speed);
    if (intent.togglePause) this.host.togglePause();
    if (intent.openWheel) this.host.openWheel();
    if (intent.callHorse) this.host.callHorse?.();
    if (intent.autorun) this.host.autorun?.();
    this.clicked = false;

    // the free cursor: what is under it, and what the pointer looks like
    const free = !mapView && !this.locked && this.modes.state === 'free';
    if (free && this.ptr.seen && this.ptr.onView) {
      this.host.pointerMove(this.ptr.x, this.ptr.y);
      this.setCursor(this.host.cursor());
    } else {
      this.host.pointerLeave();
      this.setCursor('');
    }

    // on the map the movement keys pan it instead of walking
    if (mapView && r) {
      if (!this.host.travelling()) {
        const f = intent.input.forward, s = intent.side;
        if (f || s) r.pan(-s * dt * 600, f * dt * 600);
      }
      this.pressed.clear(); this.released.clear();
      return EMPTY_INPUT;
    }
    this.pressed.clear();
    this.released.clear();
    return intent.input;
  }

  /** Is the street camera live and the interface out of the way? */
  private active(): boolean {
    if (this.host.captured() || !this.host.inGame()) return false;
    const r = this.host.renderer();
    return !!r && r.getCameraMode() === 'follow' && !this.host.travelling();
  }

  private ctx(onView: boolean): MouseCtx {
    return { active: this.active(), drawn: this.host.drawn(), locked: this.locked, onView, denied: this.denied };
  }

  /** The pointer is ours whenever the mouse should look: after a click when the browser demands one, at once after a key press. */
  private keepLock(mapView: boolean): void {
    if (mapView) { this.modes.suspend(); this.exitLock(); return; }
    // (a lock this layer gave up itself a moment ago may be taken again without a new click or key press)
    if (this.modes.state === 'wait' && !this.locked && (recentGesture() || performance.now() - this.unlockedAt < 8000)) this.requestLock();
  }

  private requestLock(): void {
    if (this.locked) return;
    const now = performance.now();
    if (now - this.lastLockTry < 300) return;
    this.lastLockTry = now;
    try { (this.surface.requestPointerLock() as unknown as Promise<void> | undefined)?.catch?.(() => { this.denied = !this.locked; }); } catch { /* old browsers throw instead */ }
  }

  private exitLock(): void {
    if (!this.locked || this.weReleasedLock) return;
    this.weReleasedLock = true;
    this.unlockedAt = performance.now();
    document.exitPointerLock();
  }

  private setCursor(css: string): void {
    if (css === this.lastCursor) return;
    this.lastCursor = css;
    this.surface.style.cursor = css;
  }

  /** The camera's ray from its world matrix (position = column 3, forward = −column 2): what a bow is aimed along. */
  private cameraRay(r: GameRenderer): NonNullable<InputState['aim']> {
    const e = r.getCamera().matrixWorld.elements;
    const a = this.aimRay;
    a.x = e[12]; a.y = e[13]; a.z = e[14];
    const dx = -e[8], dy = -e[9], dz = -e[10];
    const l = Math.hypot(dx, dy, dz) || 1;
    a.dx = dx / l; a.dy = dy / l; a.dz = dz / l;
    return a;
  }
  private readonly aimRay = { x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 1 };

  private clearHeld(): void {
    this.down.clear(); this.pressed.clear(); this.released.clear();
    this.mapper.clear();
    this.modes.clear();
    this.mapDragging = false;
  }

  // ---------------------------------------------------------------------------------------- keyboard

  private onKeyDown(e: KeyboardEvent): void {
    const t = e.target as HTMLElement | null;
    if (t && (TYPING.has(t.tagName) || t.isContentEditable)) return;
    if (e.code === 'AltLeft' || e.code === 'AltRight') { this.onAltKey(e); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const code = canon(e.code);
    if (MOVE_KEYS.has(code)) this.fingers.add(code);
    if (this.host.captured() || !this.host.inGame()) return;
    if (GAME_KEYS.has(e.code) || GAME_KEYS.has(code)) e.preventDefault();
    // a window that opened let go of every key; the one still held down walks on when it closes
    if (e.repeat) { if (MOVE_KEYS.has(code)) this.down.add(code); return; }
    if (code === KEYMAP.input.weapon) { this.onWeaponKey(); return; }
    this.down.add(code);
    this.pressed.add(code);
  }

  private onKeyUp(e: KeyboardEvent): void {
    const code = canon(e.code);
    this.fingers.delete(code);
    if (this.down.delete(code)) this.released.add(code);
  }

  /** Left Alt / Option: free the cursor to point and click, or take the mouse back (a key press is allowed to take it). */
  private onAltKey(e: KeyboardEvent): void {
    e.preventDefault();
    if (e.repeat || e.ctrlKey || e.metaKey || !this.active()) return;
    if (this.modes.toggle() === 'lock') this.requestLock(); else this.exitLock();
  }

  /** G: draw or put away. Drawing with the cursor free takes the mouse (a fight is no time to point). */
  private onWeaponKey(): void {
    if (!this.active()) return;
    this.host.toggleWeapon();
    if (this.host.drawn() && this.modes.state === 'free') { this.modes.state = 'wait'; this.requestLock(); }
  }

  // ---------------------------------------------------------------------------------------- mouse

  private onView(e: Event): boolean {
    const t = e.target as Node | null;
    return t instanceof Node && this.surface.contains(t);
  }

  private onMouseDown(e: MouseEvent): void {
    if (this.host.captured() || !this.host.inGame()) return;
    const r = this.host.renderer();
    if (r && r.getCameraMode() === 'map') {
      if (this.buttonOf(e) === 0 && !this.host.travelling()) this.mapDragging = true;
      return;
    }
    const out = this.modes.down(this.buttonOf(e), this.ctx(true));
    if (out.lock) this.requestLock();
    if (out.draw) this.host.drawToStrike();
    // (a press let go again between two frames is a blow all the same)
    if (this.modes.attack) this.clicked = true;
  }

  /** The button as the game sees it: a ctrl-click on a Mac is the right button, and a ctrl-click that began as one ends as one. */
  private ctrlButton = false;
  private buttonOf(e: MouseEvent, up = false): number {
    if (up) { const was = this.ctrlButton; if (e.button === 0) this.ctrlButton = false; return was && e.button === 0 ? 2 : e.button; }
    const b = effectiveButton(e.button, e.ctrlKey, isMac());
    this.ctrlButton = b === 2 && e.button === 0;
    return b;
  }

  private onMouseUp(e: MouseEvent): void {
    const button = this.buttonOf(e, true);
    if (button === 0) this.mapDragging = false;
    if (this.host.captured() || !this.host.inGame()) { this.modes.clear(); return; }
    this.modes.up(button);
  }
  /** The left button went down since the last frame. */
  private clicked = false;
  /** The browser refused the pointer the last time it was asked. */
  private denied = false;

  /** When the mouse last moved (performance.now ms): fighting from the keyboard turns to the foe only while it rests. */
  lastMouseMove = -1e9;

  private onMouseMove(e: MouseEvent): void {
    if (Math.abs(e.movementX) + Math.abs(e.movementY) > 2) this.lastMouseMove = performance.now();
    if (!this.ctrlButton) this.modes.held(e.buttons);
    this.ptr.x = e.clientX; this.ptr.y = e.clientY; this.ptr.onView = this.onView(e); this.ptr.seen = true;
    if (this.host.captured() || !this.host.inGame()) return;
    const r = this.host.renderer();
    if (!r) return;
    const dx = e.movementX, dy = e.movementY;
    if (!dx && !dy) return;
    if (r.getCameraMode() === 'map') {
      if (this.mapDragging && !this.host.travelling()) r.pan(dx, dy);
      return;
    }
    if (this.modes.orbiting(this.ctx(true))) {
      const s = this.host.settings();
      const look = mouseLook(dx, dy, s.mouseSensitivity, s.invertY);
      r.orbit(look.yaw, look.pitch);
    }
  }

  private onWheel(e: WheelEvent): void {
    if (this.host.captured() || !this.host.inGame()) return;
    const r = this.host.renderer();
    if (!r) return;
    e.preventDefault();
    // first person <-> over the shoulder <-> farther out <-> the map (the rig steps between them). A mouse notch is a step; a
    // touchpad swipe (dozens of small pixel events, then inertia) zooms by its length and takes one step between views
    const steps = this.wheel.feed(wheelPixels(e.deltaY, e.deltaMode, e.ctrlKey), e.deltaMode, e.timeStamp, r.getViewDistance(), r.getCameraMode() === 'follow');
    if (steps !== 0) { r.zoom(steps); this.viewDirty = performance.now(); }
  }
  private readonly wheel = new WheelGesture();

  private guardWheel(e: WheelEvent): void {
    if (e.defaultPrevented || !this.host.inGame()) return;
    const t = e.target as Element | null;
    if (!e.ctrlKey) {
      for (let n: Element | null = t; n && n !== document.documentElement; n = n.parentElement) {
        const o = getComputedStyle(n).overflowY;
        if (scrollsByItself(o, n.scrollHeight, n.clientHeight)) return;
      }
    }
    e.preventDefault();
  }

  private guardContextMenu(e: Event): void {
    if (!this.host.inGame()) return;
    const t = e.target as HTMLElement | null;
    if (t && (TYPING.has(t.tagName) || t.isContentEditable)) return;
    e.preventDefault();
  }

  private onLockChange(): void {
    const was = this.locked;
    this.locked = document.pointerLockElement === this.surface;
    if (this.locked) this.denied = false;
    if (!was && this.locked) this.modes.gained();
    if (was && !this.locked) {
      const byUs = this.weReleasedLock;
      this.weReleasedLock = false;
      this.modes.lost(byUs);
      // the browser took the pointer back (Esc): the cursor is free until Alt, the hint or a click on it
      if (!byUs) this.lockLostAt = performance.now();
    }
  }
}

function isMac(): boolean {
  const n = navigator as Navigator & { userAgentData?: { platform?: string } };
  return /mac|iphone|ipad/i.test(n.userAgentData?.platform ?? n.platform ?? '');
}

/** A key press or click happened lately enough for the browser to allow taking the pointer. */
function recentGesture(): boolean {
  const ua = (navigator as Navigator & { userActivation?: { isActive: boolean } }).userActivation;
  return !!ua && ua.isActive;
}
