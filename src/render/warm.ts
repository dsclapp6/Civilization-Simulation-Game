// Every kind of surface is a program the graphics driver has to compile, and it does so the first time one is drawn: the game
// stood still for 60 to 500 ms whenever a flag, a doorway or the first snow came into view. They are all made while the loading
// screen is up instead (docs/BROWSER-ENGINE.md §Frame budget).
import * as THREE from 'three';
import { holedOf, solidOf } from '../assets/core/materials';

/** Attributes the building shaders read; a triangle of no size, so nothing is ever seen of it. */
function speck(): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  const put = (name: string, n: number): void => { g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(3 * n), n)); };
  put('position', 3); put('normal', 3); put('uv', 2); put('color', 3); put('aSurf', 2); put('aTex', 1); put('aSway', 1); put('aLeaf', 1); put('aCenter', 3);
  return g;
}

/**
 * Compiles what the scene holds, shown or not, and what it will hold: each building material in its solid and its cuttable twin,
 * alone, in rows and in tinted rows. `draw` draws one frame, which makes the shadow pass's own programs.
 */
export function warmPrograms(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, target: THREE.WebGLRenderTarget | null,
  materials: readonly THREE.Material[], draw: () => void): void {
  const geo = speck(), root = new THREE.Group(), none = new THREE.Matrix4().makeScale(0, 0, 0);
  root.name = 'warm';
  const add = (m: THREE.Material, rows: boolean, tinted: boolean, depth?: THREE.Material): void => {
    const o = rows ? new THREE.InstancedMesh(geo, m, 1) : new THREE.Mesh(geo, m);
    if (o instanceof THREE.InstancedMesh) {
      o.setMatrixAt(0, none);
      if (tinted) o.setColorAt(0, new THREE.Color(1, 1, 1));
    } else o.scale.setScalar(0);
    o.frustumCulled = false;
    o.castShadow = o.receiveShadow = true;
    if (depth) o.customDepthMaterial = depth;
    root.add(o);
  };
  for (const m of materials) {
    if (m.name.startsWith('ml-vegetation')) continue;
    for (const t of new Set([holedOf(m), solidOf(m)])) { add(t, false, false); add(t, true, false); if (/^ml-opaque/.test(m.name)) add(t, true, true); }
  }
  const depths = new Set<string>();
  scene.traverse((o) => {
    const mesh = o as THREE.InstancedMesh;
    if (!mesh.isMesh || !mesh.customDepthMaterial || Array.isArray(mesh.material)) return;
    const key = `${mesh.customDepthMaterial.customProgramCacheKey()}|${!!mesh.isInstancedMesh}`;
    if (!depths.has(key)) { depths.add(key); add(mesh.material, !!mesh.isInstancedMesh, false, mesh.customDepthMaterial); }
  });
  scene.add(root);
  const was = renderer.getRenderTarget();
  try {
    renderer.setRenderTarget(target);
    renderer.compile(scene, camera);
    renderer.setRenderTarget(was);
    draw();
    // the driver links them side by side; asking for their uniforms waits for the last of them
    for (const p of renderer.info.programs ?? []) (p as unknown as { getUniforms(): unknown }).getUniforms();
  } finally {
    renderer.setRenderTarget(was);
    scene.remove(root);
    root.traverse((o) => { if (o instanceof THREE.InstancedMesh) o.dispose(); });
    geo.dispose();
  }
}
