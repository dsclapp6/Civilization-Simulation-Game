import type { QualityLevel } from './types';

/** The smallest and the usual step of the world's resolution, as a part of the screen's (each way). */
export const SCALE_MIN = 0.5;
const STEP = 0.05;

/** How much of the screen's resolution the world starts at: about as many pixels as the preset was made for. */
export function startScale(width: number, height: number, ratio: number, level: QualityLevel): number {
  const pixels = level === 'low' ? 1120 * 630 : level === 'medium' ? 1600 * 900 : 2560 * 1440;
  const s = Math.sqrt(pixels / Math.max(1, width * ratio * height * ratio));
  return Math.max(SCALE_MIN, Math.min(1, Math.round(s / STEP) * STEP));
}

/**
 * Keeps the frame rate by the resolution of the world (the canvas, its text and the HUD stay at the screen's). Falls as far as
 * the missed frames ask for at once; rises a step at a time after a calm spell, and waits longer each time a rise did not hold.
 * One hitch changes nothing, and frames the processor was late with do not blur the picture.
 */
export class Pacing {
  scale = 1;
  private elapsed = 0;
  private frames = 0;
  private slow = 0;
  /** Milliseconds of the frames that were not slow. */
  private even = 0;
  private warm = 0;
  private calm = 0;
  private wait = 5000;
  private sinceUp = Infinity;

  reset(scale = 1): void {
    this.scale = scale;
    this.elapsed = this.frames = this.slow = this.even = this.warm = this.calm = 0;
    this.wait = 5000;
    this.sinceUp = Infinity;
  }

  /** @param gpuMs what the graphics card spent on a late frame, where it can be asked. @returns whether the scale changed */
  sample(ms: number, target: 30 | 60, gpuMs?: number): boolean {
    if (ms <= 0 || !Number.isFinite(ms) || ms > 1000) return false;
    if (this.warm < 1200) { this.warm += ms; return false; }
    const budget = 1000 / target;
    this.frames++;
    this.elapsed += ms;
    this.sinceUp += ms;
    if (ms > budget * 1.3) this.slow++; else this.even += ms;
    if (this.elapsed < 800 || this.frames < 8) return false;
    const missed = this.slow / this.frames, mean = this.elapsed / this.frames, old = this.scale;
    const late = this.even / Math.max(1, this.frames - this.slow) > budget * 1.12;
    // (every frame a little late misses as surely as some of them very late: a throne room at 20 ms each stood at 48 a second for good)
    if (missed > 0.15 || late) {
      this.calm = 0;
      if (gpuMs === undefined || gpuMs > budget * 0.6) {
        if (this.sinceUp < 6000) { this.wait = Math.min(120000, this.wait * 2); this.sinceUp = Infinity; }
        const k = Math.max(0.75, Math.min(1, Math.sqrt((budget * 0.95) / mean)));
        this.scale = Math.max(SCALE_MIN, Math.round(Math.min(old - STEP, Math.floor((old * k) / STEP) * STEP) * 100) / 100);
      }
    } else {
      this.calm += this.elapsed;
      if (old < 1 && this.calm >= this.wait) {
        this.scale = Math.min(1, Math.round((old + STEP) * 100) / 100);
        this.calm = 0;
        this.sinceUp = 0;
      }
    }
    this.elapsed = this.frames = this.slow = this.even = 0;
    return old !== this.scale;
  }
}

/** EXT_disjoint_timer_query_webgl2, sampled asynchronously without waiting on the GPU. */
export class GpuTimer {
  private ext: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null;
  private query: WebGLQuery | null = null;
  private recording = false;
  private frames = 0;
  ms: number | undefined;

  constructor(private gl: WebGL2RenderingContext) {
    this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  }

  begin(): void {
    const { gl, ext } = this;
    if (!ext || ++this.frames % 12 !== 0 || gl.isContextLost()) return;
    if (this.query) {
      if (gl.getParameter(ext.GPU_DISJOINT_EXT)) {
        this.ms = undefined;
      } else {
        if (!gl.getQueryParameter(this.query, gl.QUERY_RESULT_AVAILABLE)) return;
        this.ms = gl.getQueryParameter(this.query, gl.QUERY_RESULT) / 1e6;
      }
      this.dispose();
    }
    this.query = gl.createQuery();
    if (!this.query) return;
    gl.beginQuery(ext.TIME_ELAPSED_EXT, this.query);
    this.recording = true;
  }

  end(): void {
    if (this.recording) this.gl.endQuery(this.ext!.TIME_ELAPSED_EXT);
    this.recording = false;
  }

  dispose(): void {
    this.end();
    if (this.query) this.gl.deleteQuery(this.query);
    this.query = null;
  }
}
