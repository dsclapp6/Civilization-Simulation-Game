import type { QualityLevel } from './types';

/** The world canvas alone is scaled. Labels and the DOM HUD stay at CSS resolution. */
export function displayRatio(width: number, height: number, dpr: number, level: QualityLevel, scale: number): number {
  const pixels = level === 'low' ? 1280 * 720 : level === 'medium' ? 1600 * 900 : 2560 * 1440;
  return Math.min(dpr, Math.sqrt(pixels / Math.max(1, width * height))) * scale;
}

/** Reject isolated hitches. Require several seconds of headroom to restore quality. */
export class Pacing {
  scale = 1;
  private elapsed = 0;
  private frames = 0;
  private slow = 0;
  private fast = 0;
  private headroom = 0;
  private warm = 0;

  reset(scale = 1): void {
    this.scale = scale;
    this.elapsed = this.frames = this.slow = this.fast = this.warm = this.headroom = 0;
  }

  sample(ms: number, target: 30 | 60): boolean {
    if (ms <= 0 || !Number.isFinite(ms) || ms > 1000) return false;
    if (this.warm < 1200) { this.warm += ms; return false; }
    const budget = 1000 / target;
    this.frames++;
    this.elapsed += ms;
    if (ms > budget * 1.22) this.slow++;
    if (ms < budget * 1.07) this.fast++;
    if (this.elapsed < 950 || this.frames < 8) return false;
    const old = this.scale;
    if (this.slow > this.frames * 0.32) {
      this.scale = Math.max(0.68, old - 0.08);
      this.headroom = 0;
    } else if (this.fast > this.frames * 0.94) {
      if (++this.headroom >= 5) {
        this.scale = Math.min(1, old + 0.04);
        this.headroom = 0;
      }
    } else this.headroom = 0;
    this.elapsed = this.frames = this.slow = this.fast = 0;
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
