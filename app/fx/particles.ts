import { Blast, type BlastSpec } from "./blast";
import type { FxMotion } from "./themes";

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  gravity: number;
  drag: number;
  size: number;
  /** Height relative to width; shards and sheets are long. */
  stretch: number;
  spin: number;
  angle: number;
  life: number;
  readonly span: number;
  readonly delay: number;
  readonly colors: readonly string[];
  readonly kind: "block" | "shard" | "coin" | "drop";
  /** Pull towards the burst origin (used by implosions). */
  readonly home?: readonly [number, number, number];
  /** Where it flies in the end, such as a coin to the wallet. */
  readonly goal?: readonly [number, number];
}

interface Stroke {
  readonly points: readonly (readonly [number, number])[];
  readonly color: string;
  readonly width: number;
  life: number;
  readonly span: number;
  readonly delay: number;
}

interface Ring {
  readonly x: number;
  readonly y: number;
  readonly reach: number;
  readonly color: string;
  life: number;
  readonly span: number;
}

const PIXEL = 3;
const MAX_PARTICLES = 420;
const rand = (lo: number, hi: number) => lo + Math.random() * (hi - lo);
const pick = <T,>(items: readonly T[]): T => items[Math.floor(Math.random() * items.length)];

/** Chunky particles on a third-resolution canvas; sleeps when nothing is alive. */
export class ParticleField {
  private readonly ctx: CanvasRenderingContext2D | null;
  private particles: Particle[] = [];
  private strokes: Stroke[] = [];
  private rings: Ring[] = [];
  private blasts: Blast[] = [];
  private frame = 0;
  private last = 0;
  private held = 0;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext("2d");
  }

  /** x and y are CSS pixels inside the canvas, and so is the place coins fly to; power is roughly 0.5 to 2. */
  burst(motion: FxMotion, colors: readonly string[], cssX: number, cssY: number, power: number, wallet?: readonly [number, number]): void {
    if (!this.ctx) return;
    const goal = wallet && [wallet[0] / PIXEL, wallet[1] / PIXEL] as const;
    const x = cssX / PIXEL;
    const y = cssY / PIXEL;
    const count = (base: number) => Math.round(base * Math.min(2, power));
    const add = (part: Partial<Particle> & Pick<Particle, "vx" | "vy">) => {
      if (this.particles.length >= MAX_PARTICLES) return;
      this.particles.push({
        x, y, gravity: 0, drag: 1.2, size: 2, stretch: 1, spin: 0, angle: 0, life: 0,
        span: 0.6, delay: 0, colors, kind: "block", ...part,
      });
    };
    const around = (n: number, speed: readonly [number, number], make: (angle: number) => Partial<Particle>) => {
      for (let i = 0; i < n; i += 1) {
        const angle = (i / n) * Math.PI * 2 + rand(-0.2, 0.2);
        const v = rand(...speed) * (0.7 + power * 0.3);
        add({ vx: Math.cos(angle) * v, vy: Math.sin(angle) * v, ...make(angle) });
      }
    };

    switch (motion) {
      case "flame":
        for (let i = 0; i < count(26); i += 1) {
          add({ x: x + rand(-16, 16), y: y + rand(-4, 20), vx: rand(-14, 14), vy: rand(-90, -34), gravity: -50, size: rand(2, 5), span: rand(0.35, 0.8), delay: rand(0, 0.1) });
        }
        break;
      case "zap":
        for (let bolt = 0; bolt < count(3); bolt += 1) {
          const angle = rand(0, Math.PI * 2);
          const points: [number, number][] = [[x, y]];
          for (let i = 1; i <= 6; i += 1) {
            points.push([x + Math.cos(angle) * i * 10 + rand(-7, 7), y + Math.sin(angle) * i * 10 + rand(-7, 7)]);
          }
          this.strokes.push({ points, color: pick(colors), width: bolt === 0 ? 2 : 1, life: 0, span: 0.2, delay: bolt * 0.045 });
        }
        around(count(12), [60, 130], () => ({ size: rand(1, 3), drag: 4, span: 0.35 }));
        break;
      case "drip":
        for (let i = 0; i < count(18); i += 1) {
          add({ x: x + rand(-18, 18), y: y + rand(-24, 4), vx: rand(-26, 26), vy: rand(-60, -5), gravity: 230, size: rand(2, 5), span: rand(0.5, 0.9), kind: "drop" });
        }
        break;
      case "shard":
        around(count(16), [50, 125], (angle) => ({ angle, spin: rand(-3, 3), size: rand(2, 3), stretch: rand(2, 4), drag: 3, gravity: 60, span: rand(0.45, 0.8), kind: "shard" }));
        this.ring(x, y, 34, colors[1]);
        break;
      case "coin":
        for (let i = 0; i < count(14); i += 1) {
          add({ x: x + rand(-8, 8), vx: rand(-48, 48), vy: rand(-130, -70), gravity: 300, drag: 0.3, size: rand(4, 6), spin: rand(8, 16), span: rand(0.7, 1), delay: i * 0.018, kind: "coin", goal });
        }
        break;
      case "implode":
        for (let i = 0; i < count(28); i += 1) {
          const angle = rand(0, Math.PI * 2);
          const reach = rand(34, 62);
          add({ x: x + Math.cos(angle) * reach, y: y + Math.sin(angle) * reach, vx: -Math.sin(angle) * 70, vy: Math.cos(angle) * 70, home: [x, y, 520], drag: 1.5, size: rand(1, 4), span: rand(0.35, 0.55) });
        }
        this.ring(x, y, 46, colors[1]);
        break;
      case "rainbow":
        colors.forEach((color, index) => {
          for (let i = 0; i < count(8); i += 1) {
            const angle = (i / count(8)) * Math.PI * 2 + index * 0.35;
            add({ vx: Math.cos(angle) * (60 + index * 22), vy: Math.sin(angle) * (60 + index * 22), colors: [color], drag: 2.4, size: 3, span: 0.7, delay: index * 0.04 });
          }
        });
        break;
      case "circuit":
        for (let trace = 0; trace < count(7); trace += 1) {
          const points: [number, number][] = [[x, y]];
          let horizontal = trace % 2 === 0;
          for (let i = 0; i < 4; i += 1) {
            const [px, py] = points[points.length - 1];
            const step = rand(8, 20) * (trace % 4 < 2 ? 1 : -1);
            points.push(horizontal ? [px + step, py] : [px, py + step]);
            horizontal = !horizontal;
          }
          this.strokes.push({ points, color: pick(colors), width: 1, life: 0, span: 0.45, delay: trace * 0.02 });
          const [ex, ey] = points[points.length - 1];
          add({ x: ex, y: ey, vx: 0, vy: 0, size: 3, span: 0.5, delay: trace * 0.02 });
        }
        break;
      case "slash":
        for (let cut = 0; cut < Math.min(3, count(2)); cut += 1) {
          const tilt = cut % 2 ? 1 : -1;
          this.strokes.push({ points: [[x - 52, y + 30 * tilt], [x + 52, y - 30 * tilt]], color: colors[cut % colors.length], width: 3, life: 0, span: 0.24, delay: cut * 0.08 });
          for (let i = 0; i < 9; i += 1) {
            const at = rand(-46, 46);
            add({ x: x + at, y: y - at * 0.58 * tilt, vx: rand(-20, 60), vy: rand(-40, 20), size: rand(1, 3), drag: 2, span: 0.45, delay: cut * 0.08 });
          }
        }
        break;
      case "wave":
        this.ring(x, y, 40, colors[0]);
        this.ring(x, y, 62, colors[2]);
        around(count(18), [70, 120], () => ({ gravity: 200, size: rand(2, 4), span: rand(0.45, 0.75), kind: "drop" }));
        break;
      case "sparks":
        for (let i = 0; i < count(26); i += 1) {
          const angle = rand(-Math.PI * 0.95, -Math.PI * 0.05);
          const v = rand(70, 190);
          add({ y: y + 12, vx: Math.cos(angle) * v, vy: Math.sin(angle) * v, gravity: 340, size: rand(1, 3), span: rand(0.4, 0.85) });
        }
        break;
      case "sheets":
        for (let i = 0; i < count(10); i += 1) {
          add({ vx: rand(-70, 70), vy: rand(-90, -20), gravity: 70, drag: 1.6, size: rand(4, 6), stretch: 1.4, angle: rand(0, 6), spin: rand(-7, 7), span: rand(0.6, 1), kind: "shard" });
        }
        break;
    }
    this.wake();
  }

  /** Sets off an elemental explosion; every point is in CSS pixels. */
  detonate({ at, sources, others, ...rest }: BlastSpec): void {
    if (!this.ctx) return;
    const shrink = ([x, y]: readonly [number, number]) => [x / PIXEL, y / PIXEL] as const;
    this.blasts.push(new Blast({
      ...rest,
      at: shrink(at),
      sources: sources.map(([from, colors]) => [shrink(from), colors] as const),
      others: others.map(shrink),
    }));
    this.wake();
  }

  /** Holds every particle in place until the given performance.now() time. */
  holdUntil(time: number): void {
    this.held = time;
  }

  /** Four-colour paper rain for cleared rounds. */
  confetti(colors: readonly string[], amount = 90): void {
    if (!this.ctx) return;
    const width = this.canvas.clientWidth / PIXEL;
    for (let i = 0; i < amount; i += 1) {
      this.particles.push({
        x: rand(0, width), y: rand(-40, -4), vx: rand(-18, 18), vy: rand(40, 110), gravity: 50, drag: 0.6,
        size: rand(2, 4), stretch: rand(1, 2), spin: rand(-9, 9), angle: rand(0, 6), life: 0, span: rand(1.3, 2.2),
        delay: rand(0, 0.5), colors: [pick(colors)], kind: "shard",
      });
    }
    this.wake();
  }

  private ring(x: number, y: number, reach: number, color: string): void {
    this.rings.push({ x, y, reach, color, life: 0, span: 0.36 });
  }

  private wake(): void {
    if (!this.ctx || this.frame) return;
    this.canvas.width = Math.ceil(this.canvas.clientWidth / PIXEL);
    this.canvas.height = Math.ceil(this.canvas.clientHeight / PIXEL);
    this.last = performance.now();
    this.frame = requestAnimationFrame(this.tick);
  }

  private readonly tick = (now: number): void => {
    if (now < this.held) {
      this.last = now;
      this.frame = requestAnimationFrame(this.tick);
      return;
    }
    const ctx = this.ctx!;
    const elapsed = Math.max(0, now - this.last) / 1000;
    const dt = Math.min(0.05, elapsed);
    this.last = now;
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

    this.rings = this.rings.filter((ring) => (ring.life += dt) < ring.span);
    for (const ring of this.rings) {
      const t = ring.life / ring.span;
      ctx.fillStyle = ring.color;
      ctx.globalAlpha = 1 - t;
      const radius = ring.reach * (1 - (1 - t) ** 3);
      const dots = Math.max(12, Math.round(radius * 2.4));
      const width = t < 0.5 ? 2 : 1;
      for (let i = 0; i < dots; i += 1) {
        const angle = (i / dots) * Math.PI * 2;
        ctx.fillRect(Math.round(ring.x + Math.cos(angle) * radius), Math.round(ring.y + Math.sin(angle) * radius), width, width);
      }
    }

    this.strokes = this.strokes.filter((stroke) => (stroke.life += dt) < stroke.span + stroke.delay);
    for (const stroke of this.strokes) {
      const t = (stroke.life - stroke.delay) / stroke.span;
      if (t < 0) continue;
      ctx.fillStyle = stroke.color;
      ctx.globalAlpha = t < 0.6 ? 1 : 1 - (t - 0.6) / 0.4;
      const shown = Math.min(1, t * 2.5) * (stroke.points.length - 1);
      for (let i = 0; i < shown; i += 1) {
        const [ax, ay] = stroke.points[i];
        const [bx, by] = stroke.points[i + 1];
        const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay)));
        for (let s = 0; s <= steps * Math.min(1, shown - i); s += 1) {
          ctx.fillRect(Math.round(ax + ((bx - ax) * s) / steps), Math.round(ay + ((by - ay) * s) / steps), stroke.width, stroke.width);
        }
      }
    }

    this.particles = this.particles.filter((p) => (p.life += dt) < p.span + p.delay);
    for (const p of this.particles) {
      const age = p.life - p.delay;
      if (age < 0) continue;
      if (p.home) {
        const [hx, hy, pull] = p.home;
        const distance = Math.max(4, Math.hypot(hx - p.x, hy - p.y));
        p.vx += ((hx - p.x) / distance) * pull * dt;
        p.vy += ((hy - p.y) / distance) * pull * dt;
      }
      const t = age / p.span;
      if (p.goal && t > 0.3) {
        const pull = 1 - Math.exp(-dt * 26 * (t - 0.3));
        p.x += (p.goal[0] - p.x) * pull;
        p.y += (p.goal[1] - p.y) * pull;
        p.vx *= 1 - pull;
        p.vy *= 1 - pull;
      }
      const drag = Math.exp(-p.drag * dt);
      p.vx *= drag;
      p.vy = p.vy * drag + p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.angle += p.spin * dt;
      ctx.globalAlpha = t < 0.75 ? 1 : 1 - (t - 0.75) * 4;
      ctx.fillStyle = p.colors[Math.min(p.colors.length - 1, Math.floor(t * p.colors.length))];
      const size = Math.max(1, Math.round(p.size * (p.kind === "coin" ? 1 : 1 - t * 0.6)));
      const px = Math.round(p.x);
      const py = Math.round(p.y);
      if (p.kind === "coin") {
        const width = Math.max(1, Math.round(size * Math.abs(Math.cos(p.angle))));
        ctx.fillRect(px - (width >> 1), py - (size >> 1), width, size);
      } else if (p.kind === "shard") {
        // Stepped line instead of ctx.rotate keeps the pixels square.
        const length = Math.round(size * p.stretch);
        for (let i = 0; i < length; i += 1) {
          ctx.fillRect(Math.round(p.x + Math.cos(p.angle) * i), Math.round(p.y + Math.sin(p.angle) * i), Math.max(1, size - 1), Math.max(1, size - 1));
        }
      } else if (p.kind === "drop") {
        ctx.fillRect(px, py, size, size);
        ctx.fillRect(px + (size >> 2), py - size, Math.max(1, size >> 1), size);
      } else {
        ctx.fillRect(px, py, size, size);
      }
    }
    // Explosions keep real time on slow devices, so they stay on their sound and name.
    this.blasts = this.blasts.filter((blast) => blast.draw(ctx, Math.min(0.25, elapsed)));
    ctx.globalAlpha = 1;

    const alive = this.particles.length + this.strokes.length + this.rings.length + this.blasts.length > 0;
    this.frame = alive ? requestAnimationFrame(this.tick) : 0;
    if (!alive) ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
  };

  dispose(): void {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
  }
}
