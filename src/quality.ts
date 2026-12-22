/** Trades resolution for frame rate when a device cannot keep up. */
export class AdaptiveResolution {
  ratio: number;
  private time = 0;
  private frames = 0;
  private good = 0;
  private ceiling: number;
  private readonly min: number;

  /** Starts at `initial` and only goes towards `max` once frames have proved fast enough. */
  constructor(
    max: number,
    private readonly targetFps: number,
    initial = max,
  ) {
    this.ratio = initial;
    this.ceiling = max;
    this.min = Math.min(0.6, initial);
  }

  /** Feed each frame time; returns true when the ratio changed. */
  sample(dt: number): boolean {
    this.time += dt;
    this.frames++;
    if (this.time < 2) return false;
    const fps = this.frames / this.time;
    this.time = this.frames = 0;
    if (fps < this.targetFps * 0.85 && this.ratio > this.min) {
      // never climb back to a ratio that has already proved too slow
      this.ceiling = this.ratio - 0.05;
      this.ratio = Math.max(this.min, this.ratio * 0.82);
      this.good = 0;
      return true;
    }
    this.good = fps > this.targetFps ? this.good + 1 : 0;
    if (this.good >= 3 && this.ratio < this.ceiling) {
      this.ratio = Math.min(this.ceiling, this.ratio * 1.12);
      this.good = 0;
      return true;
    }
    return false;
  }
}
