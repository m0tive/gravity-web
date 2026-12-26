/** A fixed pool of particles in typed arrays: nothing is allocated while the game runs. */

export const MAX_PARTICLES = 600;

export class Particles {
  readonly x = new Float32Array(MAX_PARTICLES);
  readonly y = new Float32Array(MAX_PARTICLES);
  readonly vx = new Float32Array(MAX_PARTICLES);
  readonly vy = new Float32Array(MAX_PARTICLES);
  readonly life = new Float32Array(MAX_PARTICLES);
  readonly span = new Float32Array(MAX_PARTICLES);
  readonly gravity = new Float32Array(MAX_PARTICLES);
  readonly drag = new Float32Array(MAX_PARTICLES);
  /** Index into the renderer's ramps; a ramp runs from young to old. */
  readonly ramp = new Uint8Array(MAX_PARTICLES);
  readonly size = new Uint8Array(MAX_PARTICLES);
  /** What touching terrain does: 0 nothing, 1 dies, 2 comes to rest. */
  readonly solid = new Uint8Array(MAX_PARTICLES);
  private next = 0;

  /** Takes the oldest slot when full. */
  spawn(
    x: number,
    y: number,
    vx: number,
    vy: number,
    life: number,
    ramp: number,
    size = 1,
    gravity = 0,
    drag = 0,
    solid = 1,
  ): void {
    const i = this.next;
    this.next = (i + 1) % MAX_PARTICLES;
    this.x[i] = x;
    this.y[i] = y;
    this.vx[i] = vx;
    this.vy[i] = vy;
    this.life[i] = life;
    this.span[i] = life;
    this.ramp[i] = ramp;
    this.size[i] = size;
    this.gravity[i] = gravity;
    this.drag[i] = drag;
    this.solid[i] = solid;
  }

  update(dt: number, isSolid: (x: number, y: number) => boolean): void {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      if (this.life[i]! <= 0) continue;
      this.life[i] = this.life[i]! - dt;
      const keep = Math.max(0, 1 - this.drag[i]! * dt);
      this.vx[i] = this.vx[i]! * keep;
      this.vy[i] = this.vy[i]! * keep + this.gravity[i]! * dt;
      this.x[i] = this.x[i]! + this.vx[i]! * dt;
      this.y[i] = this.y[i]! + this.vy[i]! * dt;
      if (!this.solid[i] || !isSolid(this.x[i]!, this.y[i]!)) continue;
      if (this.solid[i] === 1) {
        this.life[i] = 0;
      } else {
        this.x[i] = this.x[i]! - this.vx[i]! * dt;
        this.y[i] = this.y[i]! - this.vy[i]! * dt;
        this.vx[i] = 0;
        this.vy[i] = 0;
        this.gravity[i] = 0;
      }
    }
  }

  get alive(): number {
    let n = 0;
    for (const life of this.life) if (life > 0) n++;
    return n;
  }
}
