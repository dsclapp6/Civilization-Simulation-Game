// Run against npm run preview. Uses an isolated browser profile and a new campaign.
// No WebGL stubs, artificial delays or simulation overrides during live measurements.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const { CHROME, SOFTWARE, QUALITY = 'low', FRAMES = '600', WIDTH = '1280', HEIGHT = '720',
  SCENE = 'orbit', HEADLESS, SEED = 'millennia' } = process.env;
if (!['orbit', 'walk', 'static', 'map'].includes(SCENE)) throw Error('Unknown scene');
if (!Number.isInteger(+FRAMES) || +FRAMES < 1) throw Error('Invalid FRAMES');
const url = new URL(process.argv[2] || 'http://localhost:4173/');
url.searchParams.set('seed', SEED);
url.searchParams.set('quality', QUALITY);
url.searchParams.set(SCENE === 'static' ? 'shots' : 'profile', '1');
const browser = await chromium.launch({
  executablePath: CHROME || undefined, headless: HEADLESS === '1' || SOFTWARE === '1',
  args: SOFTWARE === '1' ? ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] : [],
});
try {
  const page = await browser.newPage({ viewport: { width: +WIDTH, height: +HEIGHT } });
  page.setDefaultTimeout(150000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  const click = name => page.getByRole('button', { name }).click();
  await page.goto(url.href);
  await page.waitForSelector('.mu-menu-main');
  const menu = await page.evaluate(() => ({
    timeMs: performance.now(),
    jsBytes: performance.getEntriesByType('resource').filter(r => r.name.endsWith('.js'))
      .reduce((n, r) => n + r.decodedBodySize, 0),
  }));
  await click(/^New (Game|run)$/i);
  await click(/Begin as a knight/i);
  await page.waitForFunction(() => window.__game?.host.screen === 'game');
  if (SCENE === 'static') {
    await page.waitForTimeout(3300);
  } else {
    await click(/^Ride out$/);
    await click(/^(Straight in|Begin)$/);
    if (SCENE === 'map') await page.keyboard.press('m');
    if (SCENE === 'walk') await page.keyboard.down('w');
  }
  const sample = await page.evaluate(async ({ scene, frames }) => {
    const game = window.__game;
    const renderer = game.session.renderer;
    const gl = document.querySelector('#viewport canvas').getContext('webgl2');
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const device = gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
    const fixed = scene === 'static';
    game.freeze(fixed);
    const interval = [], cpu = [], gpu = [], calls = [], triangles = [];
    const phases = [[], [], [], [], []], pixels = {};
    let last = performance.now(), lastGpu;
    for (let i = fixed ? -6 : -30; i < frames; i++) {
      await new Promise(requestAnimationFrame);
      const now = performance.now();
      if (fixed) game.draw();
      const end = performance.now();
      if (scene === 'orbit' && i >= 0) renderer.orbit(2 * Math.PI / frames, 0);
      if (i >= 0) {
        interval.push(now - last);
        if (fixed) cpu.push(end - now);
        else {
          game.phases.forEach((n, j) => phases[j].push(n));
          cpu.push(game.phases.reduce((a, b) => a + b, 0));
        }
        const stats = renderer.stats();
        const size = stats.pixels?.join('x') || [gl.drawingBufferWidth, gl.drawingBufferHeight].join('x');
        pixels[size] = (pixels[size] || 0) + 1;
        calls.push(stats.drawCalls);
        triangles.push(stats.triangles);
        if (stats.gpuMs != null && stats.gpuMs !== lastGpu) gpu.push(stats.gpuMs);
        lastGpu = stats.gpuMs;
      }
      last = now;
    }
    const summary = values => {
      if (!values.length) return null;
      const v = values.sort((a,b) => a - b);
      const median = (v[Math.floor((v.length-1)/2)] + v[Math.floor(v.length/2)]) / 2;
      return { n: v.length, median, p95: v[Math.ceil(0.95*v.length)-1], max: v.at(-1) };
    };
    return {
      scene, device, load: game.host.lastLoad, pixels, quality: renderer.stats().quality,
      mode: renderer.stats().cameraMode, frames, fps: 1000*frames / interval.reduce((a,b) => a + b, 0),
      over50ms: interval.filter(t => t > 50).length, intervalMs: summary(interval),
      cpuMs: summary(cpu), gpuMs: summary(gpu), phasesMs: fixed ? undefined :
        Object.fromEntries(['input','simulation','player','render','ui'].map((key,i) => [key,summary(phases[i])])),
      calls: summary(calls), triangles: summary(triangles), jsHeapBytes: performance.memory?.usedJSHeapSize,
    };
  }, { frames: +FRAMES, scene: SCENE });
  console.log(JSON.stringify({ menu, ...sample }, null, 2));
  if (errors.length) throw Error(errors.slice(0, 5).join('\n'));
} finally {
  await browser.close();
}
