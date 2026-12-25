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

/** What a hand gone hot keeps throwing around the table until it ends. Places are CSS pixels. */
export interface Storm {
  /** 1 to 5: how hot the hand runs. Every level adds a kind of motion on top of the ones before. */
  readonly level: number;
  /** One palette per element in play. */
  readonly palettes: readonly (readonly string[])[];
  /** Middle of the played cards and half their width and height. */
  readonly centre: readonly [number, number];
  readonly reach: readonly [number, number];
  /** The score board that the shots home in on. */
  readonly goal: readonly [number, number];
  /** Left, top, width, and height of that board. */
  readonly board: readonly [number, number, number, number];
}

const PIXEL = 3;
const MAX_PARTICLES = 420;
/** Fewer, larger pieces: a hundred single pixels read as noise, thirty solid ones as an explosion. */
const FEWER = 0.62;
const LARGER = 1.45;
const rand = (lo: number, hi: number) => lo + Math.random() * (hi - lo);
const pick = <T,>(items: readonly T[]): T => items[Math.floor(Math.random() * items.length)];

/** A solid round pixel cluster. */
function dot(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  const left = Math.round(x - size / 2);
  const top = Math.round(y - size / 2);
  if (size < 4) return ctx.fillRect(left, top, size, size);
  const cut = size < 7 ? 1 : 2;
  ctx.fillRect(left + cut, top, size - cut * 2, size);
  ctx.fillRect(left, top + cut, size, size - cut * 2);
  if (cut > 1) ctx.fillRect(left + 1, top + 1, size - 2, size - 2);
}

/** A closed ring of whole pixels, never a string of dots. */
function hoop(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, width: number): void {
  const inner = Math.max(0, radius - width);
  for (let dy = -Math.ceil(radius); dy <= radius; dy += 1) {
    const out = Math.round(Math.sqrt(Math.max(0, radius * radius - dy * dy)));
    const gap = Math.abs(dy) < inner ? Math.round(Math.sqrt(inner * inner - dy * dy)) : 0;
    if (out <= gap) continue;
    ctx.fillRect(Math.round(x) - out, Math.round(y) + dy, out - gap, 1);
    ctx.fillRect(Math.round(x) + gap, Math.round(y) + dy, out - gap, 1);
  }
}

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
  private storm: Storm | null = null;
  private stormTime = 0;
  /** Seconds until each kind of storm shot fires again. */
  private readonly due = { ember: 0, vent: 0, shot: 0, pop: 0, bolt: 0, rain: 0 };

  /** Boxes nothing is drawn over, on the canvas' own grid, and seconds until they are measured again. */
  private kept: readonly (readonly [number, number, number, number])[] = [];
  private keptDue = 0;

  /** `measure` gives the panels whose numbers must stay readable: left, top, width, and height in CSS pixels. */
  constructor(private readonly canvas: HTMLCanvasElement, private readonly measure: () => (readonly [number, number, number, number])[]) {
    this.ctx = canvas.getContext("2d");
  }

  /** x and y are CSS pixels inside the canvas, and so is the place coins fly to; power is roughly 0.5 to 2. */
  burst(motion: FxMotion, colors: readonly string[], cssX: number, cssY: number, power: number, wallet?: readonly [number, number]): void {
    if (!this.ctx) return;
    const goal = wallet && [wallet[0] / PIXEL, wallet[1] / PIXEL] as const;
    const x = cssX / PIXEL;
    const y = cssY / PIXEL;
    const count = (base: number) => Math.max(1, Math.round(base * (base > 8 ? FEWER : 1) * Math.min(3.2, power)));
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

  /** Sparks, splinters, and glowing scrap thrown over the whole screen from one point; `sideways` only to the right of it. */
  erupt(cssX: number, cssY: number, palettes: readonly (readonly string[])[], level: number, sideways = false): void {
    if (!this.ctx) return;
    this.wake();
    const [x, y] = [cssX / PIXEL, cssY / PIXEL];
    // The throw has to cross the screen whatever its size.
    const reach = Math.max(0.55, Math.min(1.7, this.canvas.width / 480));
    for (let i = 0; i < (50 + level * 45) * FEWER; i += 1) {
      const angle = rand(0, Math.PI * 2);
      const v = rand(60, 210 + level * 45) * reach * (sideways ? 1.5 : 1);
      const across = Math.cos(angle) * v;
      const kind = i % 4 === 0 ? "shard" : i % 9 === 0 ? "coin" : "block";
      this.spawn({
        x, y, vx: sideways ? Math.abs(across) + 25 : across, vy: Math.sin(angle) * v * 0.8 - 70 * reach, gravity: 260 * reach, drag: 0.7, angle, spin: rand(-10, 10),
        size: rand(2, kind === "coin" ? 6 : 5), stretch: rand(2, 4), span: rand(0.7, 1.2 + level * 0.12), delay: rand(0, 0.05), kind, colors: pick(palettes),
      });
    }
  }

  /** Sparks that swarm out and then run to their goal. Both places are in CSS pixels. */
  send([fromX, fromY]: readonly [number, number], [toX, toY]: readonly [number, number], colors: readonly string[], count: number): void {
    if (!this.ctx) return;
    for (let i = 0; i < count; i += 1) {
      const angle = rand(0, Math.PI * 2);
      const v = rand(30, 110);
      this.spawn({ x: fromX / PIXEL, y: fromY / PIXEL, vx: Math.cos(angle) * v, vy: Math.sin(angle) * v, goal: [toX / PIXEL, toY / PIXEL], drag: 2, size: rand(2, 4), span: rand(0.38, 0.55), delay: i * 0.012, colors });
    }
    this.wake();
  }

  /** Holds every particle in place until the given performance.now() time. */
  holdUntil(time: number): void {
    this.held = time;
  }

  /** Starts, feeds, or (with null) ends the storm. What orbits the cards flies apart when it ends. */
  setStorm(storm: Storm | null): void {
    const ended = this.storm;
    if (!this.ctx || storm === ended) return;
    this.storm = storm;
    if (storm) {
      if (!ended) this.stormTime = 0;
      this.wake();
    } else if (ended) {
      this.orbiters(ended).forEach(([x, y, colors], index) => {
        const angle = Math.atan2(y - ended.centre[1] / PIXEL, x - ended.centre[0] / PIXEL);
        for (let i = 0; i < 4; i += 1) this.spawn({ x, y, vx: Math.cos(angle + (i - 1.5) * 0.2) * rand(90, 190), vy: Math.sin(angle + (i - 1.5) * 0.2) * rand(90, 190), colors, size: rand(2, 4), drag: 2, span: 0.5, delay: index * 0.01 });
      });
    }
  }

  /** Sparks spring outward from the edges of a panel, so the numbers on it stay readable. */
  flare([left, top, width, height]: readonly [number, number, number, number], colors: readonly string[], power: number): void {
    if (!this.ctx) return;
    const [x, y, w, h] = [left / PIXEL, top / PIXEL, width / PIXEL, height / PIXEL];
    for (let i = 0; i < Math.round((22 + power * 26) * FEWER); i += 1) {
      const side = Math.random() < 0.7 ? (Math.random() < 0.6 ? 0 : 1) : 2;
      const push = rand(40, 90 + power * 70);
      this.spawn(side === 2
        ? { x: x + w, y: rand(y, y + h), vx: push, vy: rand(-50, 20), gravity: 120, colors, size: rand(2, 3 + power * 1.5), span: rand(0.35, 0.8) }
        : { x: rand(x, x + w), y: side ? y + h : y, vx: rand(-40, 40), vy: side ? push * 0.6 : -push, gravity: side ? 60 : -20, colors, size: rand(2, 3 + power * 1.5), span: rand(0.3, 0.7) });
    }
    this.wake();
  }

  private spawn(part: Partial<Particle> & Pick<Particle, "x" | "y" | "vx" | "vy" | "colors">): void {
    if (this.particles.length >= MAX_PARTICLES) return;
    this.particles.push({ gravity: 0, drag: 0.6, size: 2, stretch: 1, spin: 0, angle: 0, life: 0, span: 0.7, delay: 0, kind: "block", ...part });
  }

  /** Where the blades circling the played cards are now: x, y, palette. */
  private orbiters({ level, palettes, centre, reach }: Storm): (readonly [number, number, readonly string[]])[] {
    const count = level < 2 ? 0 : (level - 1) * 3;
    return Array.from({ length: count }, (_, index) => {
      const outer = index % 2;
      const turn = this.stormTime * (2.2 + level * 0.55) * (outer ? -0.8 : 1) + (index / count) * Math.PI * 2;
      const wide = 1.12 + outer * 0.16 + Math.sin(this.stormTime * 5 + index) * 0.05;
      return [
        (centre[0] + Math.cos(turn) * reach[0] * wide) / PIXEL,
        (centre[1] + Math.sin(turn) * reach[1] * wide * 1.15) / PIXEL,
        palettes[index % palettes.length],
      ] as const;
    });
  }

  /** The hotter the hand, the more kinds of things fly about at once. */
  private rage(ctx: CanvasRenderingContext2D, storm: Storm, dt: number): void {
    const { width: w, height: h } = this.canvas;
    const { level } = storm;
    const [cx, cy] = [storm.centre[0] / PIXEL, storm.centre[1] / PIXEL];
    const [rx, ry] = [storm.reach[0] / PIXEL, storm.reach[1] / PIXEL];
    // A phone has less room, so it gets fewer of everything.
    const room = Math.max(0.45, Math.min(1.3, (w * h) / 130000));
    const palette = () => pick(storm.palettes);
    this.stormTime += dt;
    const every = (kind: keyof ParticleField["due"], pause: number, fire: () => void) => {
      this.due[kind] -= dt;
      for (let shots = 0; this.due[kind] <= 0 && shots < 6; shots += 1) {
        this.due[kind] += pause;
        fire();
      }
      this.due[kind] = Math.max(0, this.due[kind]);
    };

    every("ember", 0.12 / (level * room), () => this.spawn({
      x: rand(0, w), y: h + 2, vx: rand(-12, 12), vy: rand(-70, -40) * (1 + level * 0.28), gravity: -26, drag: 0.2,
      size: rand(1.5, 2.5 + level * 0.8), span: rand(0.8, 1.6), colors: palette(),
    }));
    // The board that adds it all up blows off sparks for as long as the hand runs hot.
    every("vent", 0.08 / (level * room), () => {
      const [bx, by, bw, bh] = storm.board.map((value) => value / PIXEL);
      const top = Math.random() < 0.7;
      this.spawn({
        x: top ? rand(bx, bx + bw) : bx + bw, y: top ? by : rand(by, by + bh), vx: top ? rand(-14, 14) : rand(20, 60), vy: rand(-80, -30) * (1 + level * 0.15), gravity: -20,
        size: rand(2, 3.5 + level * 0.7), span: rand(0.3, 0.65), colors: palette(),
      });
    });
    if (level >= 2) {
      for (const [x, y, colors] of this.orbiters(storm)) {
        // A spinning cross of light with a tail burning out behind it.
        const arm = 3 + level;
        const turn = this.stormTime * 14 + x;
        ctx.globalAlpha = 1;
        for (let blade = 0; blade < 2; blade += 1) {
          const [dx, dy] = [Math.cos(turn + blade * Math.PI / 2), Math.sin(turn + blade * Math.PI / 2)];
          for (let i = -arm; i <= arm; i += 1) {
            ctx.fillStyle = Math.abs(i) < arm * 0.5 ? "#ffffff" : colors[1];
            ctx.fillRect(Math.round(x + dx * i), Math.round(y + dy * i), 2, 2);
          }
        }
        this.spawn({ x: x + rand(-1, 1), y: y + rand(-1, 1), vx: 0, vy: 0, size: 3 + level * 0.6, span: 0.2 + level * 0.035, colors });
      }
    }
    if (level >= 3) {
      every("shot", 0.16 / ((level - 2) * room), () => {
        const angle = rand(0, Math.PI * 2);
        const v = rand(90, 170);
        this.spawn({ x: cx + rand(-rx, rx), y: cy, vx: Math.cos(angle) * v, vy: Math.sin(angle) * v, goal: [storm.goal[0] / PIXEL, storm.goal[1] / PIXEL], size: rand(3, 5), span: rand(0.6, 0.9), colors: palette() });
      });
    }
    if (level >= 4) {
      // The lower edge of the screen catches fire.
      const colors = storm.palettes[0];
      ctx.globalAlpha = 0.9;
      colors.slice(0, 3).reverse().forEach((color, layer) => {
        ctx.fillStyle = color;
        for (let x = 0; x < w; x += 3) {
          const lick = 0.5 + 0.3 * Math.sin(x * 0.09 + this.stormTime * 9) + 0.25 * Math.sin(x * 0.23 - this.stormTime * 14);
          const height = Math.round(h * (level - 2.6) * 0.045 * Math.max(0.15, lick) * (1 - layer * 0.28));
          ctx.fillRect(x, h - height, 3, height);
        }
      });
      every("pop", 0.3 / ((level - 3) * room), () => {
        const [x, y] = [rand(w * 0.22, w * 0.98), rand(h * 0.08, h * 0.92)];
        const colors = palette();
        this.ring(x, y, rand(14, 30), colors[1]);
        for (let i = 0; i < 12; i += 1) {
          const angle = (i / 12) * Math.PI * 2;
          const v = rand(60, 110);
          this.spawn({ x, y, vx: Math.cos(angle) * v, vy: Math.sin(angle) * v, colors, size: rand(1.5, 3.5), drag: 3, span: 0.42 });
        }
      });
      every("bolt", 0.55 / (level - 3), () => {
        const colors = palette();
        const from = Math.random() < 0.5 ? 0 : w;
        const [tx, ty] = [cx + rand(-rx, rx), cy + rand(-ry, ry)];
        const start = rand(0, h * 0.5);
        const points = Array.from({ length: 9 }, (_, index) => [from + ((tx - from) * index) / 8 + (index % 8 ? rand(-6, 6) : 0), start + ((ty - start) * index) / 8 + (index % 8 ? rand(-9, 9) : 0)] as const);
        this.strokes.push({ points, color: colors[0], width: 2, life: 0, span: 0.2, delay: 0 }, { points: points.map(([x, y]) => [x + 1, y + 2] as const), color: colors[1], width: 1, life: 0, span: 0.26, delay: 0.03 });
      });
    }
    if (level >= 5) {
      every("rain", 0.07 / room, () => this.spawn({
        x: rand(0, w), y: -4, vx: rand(-70, -20), vy: rand(150, 260), gravity: 80, drag: 0.1, angle: 1.9, stretch: rand(2, 4),
        size: rand(2, 3), span: rand(0.8, 1.3), colors: palette(), kind: "shard",
      }));
    }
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
    this.keptDue = 0;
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
    if (this.storm) this.rage(ctx, this.storm, dt);

    this.rings = this.rings.filter((ring) => (ring.life += dt) < ring.span);
    for (const ring of this.rings) {
      const t = ring.life / ring.span;
      ctx.fillStyle = ring.color;
      ctx.globalAlpha = 1;
      hoop(ctx, ring.x, ring.y, ring.reach * (1 - (1 - t) ** 3), Math.max(1, Math.round(5 * (1 - t))));
    }

    this.strokes = this.strokes.filter((stroke) => (stroke.life += dt) < stroke.span + stroke.delay);
    for (const stroke of this.strokes) {
      const t = (stroke.life - stroke.delay) / stroke.span;
      if (t < 0) continue;
      ctx.fillStyle = stroke.color;
      ctx.globalAlpha = 1;
      const width = Math.max(1, Math.round((stroke.width + 1) * (t < 0.5 ? 1 : 2 - t * 2)));
      const shown = Math.min(1, t * 2.5) * (stroke.points.length - 1);
      for (let i = 0; i < shown; i += 1) {
        const [ax, ay] = stroke.points[i];
        const [bx, by] = stroke.points[i + 1];
        const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay)));
        for (let s = 0; s <= steps * Math.min(1, shown - i); s += 1) {
          ctx.fillRect(Math.round(ax + ((bx - ax) * s) / steps), Math.round(ay + ((by - ay) * s) / steps), width, width);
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
      // Pieces shrink away instead of turning see-through, so they stay one flat colour to the end.
      ctx.globalAlpha = 1;
      ctx.fillStyle = p.colors[Math.min(p.colors.length - 1, Math.floor(t * p.colors.length))];
      const size = Math.max(1, Math.round(p.size * LARGER * (p.kind === "coin" && t < 0.85 ? 1 : 1 - t ** 1.6)));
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
        dot(ctx, px, py, size);
        ctx.fillRect(px - (size >> 2), py - size, Math.max(1, size >> 1), size);
      } else {
        dot(ctx, px, py, size);
      }
    }
    // Explosions keep real time on slow devices, so they stay on their sound and name.
    this.blasts = this.blasts.filter((blast) => blast.draw(ctx, Math.min(0.25, elapsed)));
    ctx.globalAlpha = 1;
    // Whatever flies past a score panel flies behind it.
    if ((this.keptDue -= dt) <= 0) {
      this.keptDue = 0.4;
      this.kept = this.measure().map(([x, y, w, h]) => [Math.ceil(x / PIXEL), Math.ceil(y / PIXEL), Math.floor(w / PIXEL), Math.floor(h / PIXEL)] as const);
    }
    for (const box of this.kept) ctx.clearRect(...box);

    const alive = this.storm !== null || this.particles.length + this.strokes.length + this.rings.length + this.blasts.length > 0;
    this.frame = alive ? requestAnimationFrame(this.tick) : 0;
    if (!alive) ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
  };

  dispose(): void {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
  }
}
