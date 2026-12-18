// The hero's portrait (the Gear tab, docs/HERO.md §Gear on the body): the same character models as the world, drawn alone in a
// small lit studio into a float render target, tone-mapped on the CPU and put into a 2D canvas the UI owns. Drawn only when asked
// (a piece put on, the figure turned), so it costs nothing per frame.
import * as THREE from 'three';
import type { AssetLibrary, CharacterLayer } from '../assets/types';
import type { CharacterDrawItem, PortraitSpec } from '../core/view';

export interface Portrait {
  /** Draws `item` into `canvas` (sized by its CSS box and the device pixel ratio). False when nothing could be drawn. */
  draw(canvas: HTMLCanvasElement, item: CharacterDrawItem, spec: PortraitSpec, env: THREE.Texture | null, exposure: number): boolean;
  dispose(): void;
}

/** ACES filmic (Narkowicz's fit), then the sRGB curve: what the world's tone mapping does, near enough. */
function toSrgb8(x: number): number {
  const a = (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14);
  const c = Math.min(1, Math.max(0, a));
  const s = c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
  return Math.round(s * 255);
}

export function createPortrait(renderer: THREE.WebGLRenderer, assets: AssetLibrary): Portrait {
  const scene = new THREE.Scene();
  const layer: CharacterLayer = assets.createCharacterLayer();
  scene.add(layer.object);
  // a painter's light: a warm key from the front left and above, a cool sky, a rim from behind to lift the outline off the ground
  const hemi = new THREE.HemisphereLight(0xdfe7ff, 0x5a4632, 1.15);
  const key = new THREE.DirectionalLight(0xfff1dc, 2.6);
  key.position.set(1.6, 3.2, 2.6);
  const rim = new THREE.DirectionalLight(0xc8d6ff, 1.5);
  rim.position.set(-2.2, 2.4, -2.8);
  const fill = new THREE.DirectionalLight(0xffe2c4, 0.45);
  fill.position.set(-2, 1, 2);
  scene.add(hemi, key, rim, fill);
  const camera = new THREE.PerspectiveCamera(26, 0.72, 0.1, 30);
  let target: THREE.WebGLRenderTarget | null = null;
  let buf: Float32Array | null = null;
  const clear = new THREE.Color();
  let lastLook = '';
  let version = 1;

  function ensureTarget(w: number, h: number): THREE.WebGLRenderTarget {
    if (target && target.width === w && target.height === h) return target;
    target?.dispose();
    target = new THREE.WebGLRenderTarget(w, h, { type: THREE.FloatType, samples: 4, depthBuffer: true });
    buf = new Float32Array(w * h * 4);
    return target;
  }

  return {
    draw(canvas, item, spec, env, exposure) {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const cssW = Math.max(40, canvas.clientWidth || canvas.width), cssH = Math.max(60, canvas.clientHeight || canvas.height);
      const w = Math.round(cssW * dpr), h = Math.round(cssH * dpr);
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      const rt = ensureTarget(w, h);
      // the look changes only when a piece is put on: a new version rebuilds the body once
      const lk = JSON.stringify(item.look);
      if (lk !== lastLook) { lastLook = lk; version++; }
      item.lookVersion = version;
      // frame the whole figure, a little room above the helm and below the feet
      const tall = (item.look.height || 1.7) + 0.2;
      const fov = THREE.MathUtils.degToRad(camera.fov);
      const dist = (tall / 2) / Math.tan(fov / 2) * 1.08;
      camera.aspect = w / h;
      camera.position.set(0, tall * 0.52, dist);
      camera.lookAt(0, tall * 0.47, 0);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      scene.environment = env;
      // let the animator settle into the pose (a cross-fade on the first frames)
      layer.update([item], 0, camera);
      item.animTime = spec.animTime ?? 0.4;
      for (let i = 0; i < 6; i++) layer.update([item], 0.05, camera);
      const prevTarget = renderer.getRenderTarget();
      const prevAlpha = renderer.getClearAlpha();
      renderer.getClearColor(clear);
      const prevShadow = renderer.shadowMap.autoUpdate;
      renderer.shadowMap.autoUpdate = false;
      try {
        renderer.setRenderTarget(rt);
        renderer.setClearColor(0x000000, 0);
        renderer.clear(true, true, true);
        renderer.render(scene, camera);
        renderer.readRenderTargetPixels(rt, 0, 0, w, h, buf!);
      } catch {
        return false;
      } finally {
        renderer.setRenderTarget(prevTarget);
        renderer.setClearColor(clear, prevAlpha);
        renderer.shadowMap.autoUpdate = prevShadow;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx || !buf) return false;
      const img = ctx.createImageData(w, h);
      const out = img.data;
      const ex = exposure;
      for (let y = 0; y < h; y++) {
        const src = (h - 1 - y) * w * 4, dst = y * w * 4;
        for (let x = 0; x < w * 4; x += 4) {
          const a = buf[src + x + 3];
          if (a <= 0.002) { out[dst + x + 3] = 0; continue; }
          const inv = 1 / Math.min(1, a);
          out[dst + x] = toSrgb8(buf[src + x] * inv * ex);
          out[dst + x + 1] = toSrgb8(buf[src + x + 1] * inv * ex);
          out[dst + x + 2] = toSrgb8(buf[src + x + 2] * inv * ex);
          out[dst + x + 3] = Math.round(Math.min(1, a) * 255);
        }
      }
      ctx.putImageData(img, 0, 0);
      return true;
    },
    dispose() {
      layer.dispose();
      target?.dispose();
      target = null;
    },
  };
}
