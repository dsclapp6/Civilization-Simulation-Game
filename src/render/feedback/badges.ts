// The small shield over a fighting man's head (CharacterDrawItem.badge, docs/HERO.md §Health): his level, tinted by how he compares
// with the player, and once he is in a fight a thin bar of his health under it. DOM (CSS2D), at most MAX_BADGES at once, nearest first.
// It says what no word needs to: ride on, or draw.
import * as THREE from 'three';
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import type { CharacterDrawItem } from '../../core/view';

export const MAX_BADGES = 14;
/** Foes are marked from this far, other men at arms only close by (m). */
export const FOE_RANGE = 48;
export const OTHER_RANGE = 9;

const CSS = `
.mil-lvl{pointer-events:none;display:flex;flex-direction:column;align-items:center;gap:2px;}
.mil-lvl-s{width:22px;height:25px;display:flex;align-items:center;justify-content:center;font:700 12px/1 Georgia,"Times New Roman",serif;color:#fff8e6;
 clip-path:polygon(0 0,100% 0,100% 62%,50% 100%,0 62%);padding-bottom:4px;box-sizing:border-box;background:var(--c,#6d6252);text-shadow:0 1px 2px #000;}
.mil-lvl-w{filter:drop-shadow(0 0 1px #1a1008) drop-shadow(0 1px 2px rgba(0,0,0,.8));}
.mil-lvl-b{width:46px;height:5px;background:rgba(16,10,6,.8);border:1px solid rgba(0,0,0,.75);border-radius:2px;overflow:hidden;}
.mil-lvl-b>i{display:block;height:100%;background:linear-gradient(#e2574a,#a02a20);}
`;
let installed = false;

/** The colour of a level against the player's own: grey (no match), green, gold (his equal), orange, red. */
export function badgeColour(level: number, mine: number): string {
  const d = level - mine;
  return d <= -4 ? '#6d6a62' : d <= -1 ? '#4f7f3f' : d <= 1 ? '#a8862c' : d <= 4 ? '#b8581f' : '#9c1f1f';
}

interface Slot { obj: CSS2DObject; el: HTMLElement; wrap: HTMLElement; shield: HTMLElement; bar: HTMLElement; fill: HTMLElement; text: string; colour: string; w: number; op: string }

/** This many men at blows about you make it a battle: then only foes and those you have struck are marked. */
export const BATTLE_SIZE = 14;

/** Whom to badge this frame: foes first, then the nearest (pure; for tests). */
export function pickBadges(chars: readonly CharacterDrawItem[], cam: { x: number; y: number; z: number }, max = MAX_BADGES): Array<{ it: CharacterDrawItem; d: number }> {
  const out: Array<{ it: CharacterDrawItem; d: number }> = [];
  let fighting = 0;
  for (const it of chars) if (it.badge?.hp !== undefined && it.anim !== 'dead') fighting++;
  const battle = fighting >= BATTLE_SIZE;
  for (const it of chars) {
    const b = it.badge;
    if (battle && b && !b.foe && !b.struck) continue;
    if (!b || it.highlight === 3 || it.anim === 'dead') continue;
    const d = Math.hypot(it.x - cam.x, it.y + 1.6 - cam.y, it.z - cam.z);
    if (d > (b.foe ? FOE_RANGE : OTHER_RANGE)) continue;
    out.push({ it, d });
  }
  out.sort((a, b) => (a.it.badge!.foe ? 0 : 100) + a.d - (b.it.badge!.foe ? 0 : 100) - b.d);
  if (out.length > max) out.length = max;
  return out;
}

export class LevelBadges {
  readonly scene = new THREE.Group();
  private readonly slots: Slot[] = [];
  occluded?: (from: THREE.Vector3, to: THREE.Vector3) => boolean;
  private readonly to = new THREE.Vector3();
  private readonly occ = new Map<number, { f: number; v: boolean }>();
  private frame = 0;
  shown = 0;

  constructor() {
    this.scene.name = 'level-badges';
    if (typeof document === 'undefined') return;
    if (!installed) { installed = true; const s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s); }
    for (let i = 0; i < MAX_BADGES; i++) {
      const el = document.createElement('div'); el.className = 'mil-lvl';
      const wrap = document.createElement('div'); wrap.className = 'mil-lvl-w';
      const shield = document.createElement('div'); shield.className = 'mil-lvl-s';
      const bar = document.createElement('div'); bar.className = 'mil-lvl-b';
      const fill = document.createElement('i');
      wrap.append(shield); bar.append(fill); el.append(wrap, bar);
      const obj = new CSS2DObject(el);
      obj.center.set(0.5, 1); obj.visible = false;
      this.scene.add(obj);
      this.slots.push({ obj, el, wrap, shield, bar, fill, text: '', colour: '', w: -1, op: '' });
    }
  }

  update(chars: readonly CharacterDrawItem[], camera: THREE.PerspectiveCamera, mine: number, show: boolean): void {
    if (!this.slots.length) return;
    this.frame++;
    if (this.occ.size > 200) this.occ.clear();
    const cp = camera.position;
    const list = show ? pickBadges(chars, cp) : [];
    this.shown = 0;
    for (let i = 0; i < this.slots.length; i++) {
      const s = this.slots[i], l = list[i];
      if (!l) { s.obj.visible = false; continue; }
      const it = l.it, b = it.badge!;
      const h = it.look.height + (it.mount ? 1.25 : 0);
      if (this.occluded) {
        let c = this.occ.get(it.id);
        if (!c || this.frame - c.f > 6) { c = { f: this.frame, v: this.occluded(cp, this.to.set(it.x, it.y + h * 0.8, it.z)) }; this.occ.set(it.id, c); }
        if (c.v) { s.obj.visible = false; continue; }
      }
      // over the name, where there is one
      const named = !!it.label && l.d < (it.labelRange ?? 15);
      s.obj.position.set(it.x, it.y + h + (named ? 0.42 + l.d * 0.03 : 0.28), it.z);
      s.obj.visible = true; this.shown++;
      const text = String(b.level);
      if (s.text !== text) { s.text = text; s.shield.textContent = text; }
      const colour = badgeColour(b.level, mine);
      if (s.colour !== colour) { s.colour = colour; s.shield.style.setProperty('--c', colour); }
      const w = b.hp === undefined ? -1 : Math.round(b.hp * 100);
      if (s.w !== w) { s.w = w; s.bar.style.display = w < 0 ? 'none' : ''; s.fill.style.width = `${Math.max(0, w)}%`; }
      const op = Math.max(0.35, Math.min(1, 1.25 - l.d / FOE_RANGE)).toFixed(2);
      if (s.op !== op) { s.op = op; s.el.style.opacity = op; }
    }
  }

  dispose(): void { for (const s of this.slots) s.obj.element.remove(); this.scene.clear(); }
}
