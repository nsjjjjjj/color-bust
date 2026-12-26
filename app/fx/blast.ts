import type { ReactionId } from "../../lib/game/reactions";

/** Seconds the two elements spend rushing together before they go off. */
export const CHARGE_S = 0.1;

type Point = readonly [x: number, y: number];
/** One cloud colour, cel-shaded: rim, body, and lit core. */
export type Shade = readonly [rim: string, body: string, core: string];

interface BlastLook {
  /** Shock wave, screen tint, and name colour. */
  readonly flash: string;
  /** Cloud colours from detonation to the last wisp. */
  readonly fire: readonly Shade[];
  readonly smoke: readonly Shade[];
  readonly fireReach: number;
  readonly smokeCount: number;
  readonly smokeReach: number;
  /** Upward drift of the smoke in pixels per second. */
  readonly smokeRise: number;
  readonly smokeSpan: number;
  readonly bits: { readonly kind: Bit["kind"]; readonly count: number; readonly speed: number; readonly gravity: number; readonly colors: readonly string[] };
  readonly bolts?: { readonly count: number; readonly reach: number; readonly colors: readonly [glow: string, core: string] };
  /** Lightning from the top of the screen that forks to every card on the table. */
  readonly strike?: true;
  readonly spikes?: number;
  readonly bubbles?: number;
  /** Smoke climbs on a stem and rolls out into a cap. */
  readonly mushroom?: true;
  /** Small follow-up explosions around the first. */
  readonly pops?: number;
}

export const BLAST_LOOKS: Readonly<Record<ReactionId, BlastLook>> = {
  // A venom sac bursting into a purple toxic mushroom.
  "toxic-blast": {
    flash: "#b6f24a",
    fire: [["#a6e03a", "#efffb8", "#ffffff"], ["#4f9e24", "#a6e83a", "#efffb8"], ["#55297d", "#5fae2a", "#b6f24a"]],
    smoke: [["#5f9320", "#8fd42a", "#d8ff6a"], ["#5a3c8e", "#7f49bd", "#b583e6"], ["#3f3a7a", "#5e3e92", "#7f49bd"]],
    fireReach: 38, smokeCount: 24, smokeReach: 34, smokeRise: 78, smokeSpan: 1.15,
    bits: { kind: "drop", count: 26, speed: 180, gravity: 260, colors: ["#efffb8", "#8fd42a", "#b06bff"] },
    bubbles: 14, pops: 3, mushroom: true,
  },
  // Acid thrown everywhere with current crawling through it.
  "acid-current": {
    flash: "#f2ff4a",
    fire: [["#b8d81a", "#f6ffb0", "#ffffff"], ["#5fae1e", "#c8f03a", "#f6ffb0"], ["#2c7a2a", "#7dd42a", "#d8ff6a"]],
    smoke: [["#3a934d", "#7dd42a", "#c8f03a"], ["#327d5a", "#429a51", "#7dd42a"]],
    fireReach: 36, smokeCount: 12, smokeReach: 38, smokeRise: 12, smokeSpan: 0.6,
    bits: { kind: "drop", count: 40, speed: 215, gravity: 330, colors: ["#f6ffb0", "#c8f03a", "#5fae1e"] },
    bolts: { count: 6, reach: 84, colors: ["#d8d81a", "#ffffff"] },
    bubbles: 7,
  },
  // The brightest: a bank of capacitors going off in a rattle of sparks.
  overcharge: {
    flash: "#ffe14a",
    fire: [["#ffe14a", "#ffffff", "#ffffff"], ["#ffa01f", "#ffe14a", "#ffffff"], ["#e0401a", "#ff8a1f", "#ffe14a"]],
    smoke: [["#843a2e", "#a3481f", "#ff8a1f"], ["#603359", "#7c4764", "#a3481f"]],
    fireReach: 42, smokeCount: 12, smokeReach: 42, smokeRise: 22, smokeSpan: 0.6,
    bits: { kind: "spark", count: 46, speed: 330, gravity: 120, colors: ["#ffffff", "#fff27a", "#ffa01f"] },
    bolts: { count: 10, reach: 108, colors: ["#ffb01f", "#fffbe0"] },
    pops: 5,
  },
  // A pressure vessel bursting: huge, white, and slow to clear.
  "steam-burst": {
    flash: "#dff8ff",
    fire: [["#ffb03a", "#fff1d0", "#ffffff"], ["#a8dcee", "#f2fdff", "#ffffff"], ["#7fb8d0", "#d4f2fb", "#ffffff"]],
    smoke: [["#bad3f3", "#f8fbff", "#ffffff"], ["#96b0e0", "#e0effe", "#ffffff"], ["#7185c5", "#afcaef", "#f1f8ff"]],
    fireReach: 44, smokeCount: 32, smokeReach: 74, smokeRise: 30, smokeSpan: 1.15,
    bits: { kind: "ember", count: 20, speed: 200, gravity: 150, colors: ["#fff1a8", "#ff8a2a", "#8fe9ff"] },
  },
  // Thunder: a strike from above that jumps between the cards.
  "chain-bolt": {
    flash: "#8fe4ff",
    fire: [["#8fe4ff", "#ffffff", "#ffffff"], ["#3aa0ff", "#bdf3ff", "#ffffff"], ["#2f58d8", "#5cc6ff", "#fff27a"]],
    smoke: [["#2f479a", "#3a78c8", "#d5e7fb"]],
    fireReach: 30, smokeCount: 8, smokeReach: 30, smokeRise: 14, smokeSpan: 0.45,
    bits: { kind: "shard", count: 24, speed: 240, gravity: 170, colors: ["#ffffff", "#bdf3ff", "#fff27a"] },
    bolts: { count: 5, reach: 82, colors: ["#4fb4ff", "#ffffff"] },
    strike: true,
  },
  // Crystal erupts outwards, holds for a beat, then shatters.
  crystallize: {
    flash: "#7dffd0",
    fire: [["#7dffd0", "#e8fff6", "#ffffff"], ["#2fc4a0", "#9af5dc", "#ffffff"]],
    smoke: [["#2e8793", "#4fd0b8", "#c8fff0"], ["#2c6b7f", "#37919a", "#4fd0b8"]],
    fireReach: 22, smokeCount: 12, smokeReach: 48, smokeRise: 6, smokeSpan: 0.7,
    bits: { kind: "shard", count: 14, speed: 180, gravity: 130, colors: ["#ffffff", "#9af5dc", "#5cc6ff"] },
    spikes: 15,
  },
};

interface Puff { x: number; y: number; vx: number; vy: number; rise: number; readonly drag: number; readonly r: number; readonly at: number; readonly span: number; readonly shades: readonly Shade[] }
interface Bit { x: number; y: number; vx: number; vy: number; readonly gravity: number; readonly size: number; readonly at: number; readonly span: number; readonly color: string; readonly kind: "ember" | "drop" | "spark" | "shard" }
interface Bolt { readonly from: Point; readonly to: Point; readonly width: number; readonly at: number; readonly span: number; readonly colors: readonly [string, string]; shape: readonly Point[]; reshape: number }
interface Spike { readonly angle: number; readonly length: number; readonly width: number; readonly at: number; broken: boolean }
interface Wave { readonly reach: number; readonly at: number; readonly span: number; readonly width: number; readonly color: string }
interface Bubble { x: number; y: number; readonly r: number; readonly at: number; readonly span: number }

const TAU = Math.PI * 2;
const SPIKE_BREAK_S = 0.3;
export const rand = (lo: number, hi: number) => lo + Math.random() * (hi - lo);
export const pick = <T,>(items: readonly T[]): T => items[Math.floor(Math.random() * items.length)];

/** Rows of whole pixels, so no edge is ever smoothed. */
export function disc(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  const radius = Math.round(r);
  const [cx, cy] = [Math.round(x), Math.round(y)];
  for (let dy = -radius; dy <= radius; dy += 1) {
    const half = Math.round(Math.sqrt(radius * radius - dy * dy));
    if (half > 0) ctx.fillRect(cx - half, cy + dy, half * 2, 1);
  }
}

/** One puff of a cloud as it stands right now. */
export interface Shaded { readonly x: number; readonly y: number; readonly r: number; readonly shade: Shade }

/** Three passes over all puffs melt them into one shaded cloud. */
export function drawCloud(ctx: CanvasRenderingContext2D, puffs: readonly Shaded[]): void {
  for (const layer of [0, 1, 2] as const) {
    for (const { x, y, r, shade } of puffs) {
      const size = layer === 0 ? r : layer === 1 ? r - Math.max(1.5, r * 0.18) : r * 0.45;
      if (size < 1) continue;
      ctx.fillStyle = shade[layer];
      disc(ctx, x - (layer === 2 ? r * 0.22 : 0), y - (layer === 0 ? 0 : layer * r * 0.12), size);
    }
  }
}

function line(ctx: CanvasRenderingContext2D, [ax, ay]: Point, [bx, by]: Point, width: number, taper = 0): void {
  const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay)));
  for (let i = 0; i <= steps; i += 1) {
    const size = Math.max(1, Math.round(width * (1 - (i / steps) * taper)));
    ctx.fillRect(Math.round(ax + ((bx - ax) * i) / steps - size / 2), Math.round(ay + ((by - ay) * i) / steps - size / 2), size, size);
  }
}

function jagged([ax, ay]: Point, [bx, by]: Point): readonly Point[] {
  const distance = Math.hypot(bx - ax, by - ay);
  const joints = Math.max(3, Math.round(distance / 11));
  const [nx, ny] = [-(by - ay) / (distance || 1), (bx - ax) / (distance || 1)];
  return Array.from({ length: joints + 1 }, (_, i): Point => {
    const t = i / joints;
    const off = i === 0 || i === joints ? 0 : rand(-7, 7);
    return [ax + (bx - ax) * t + nx * off, ay + (by - ay) * t + ny * off];
  });
}

export interface BlastSpec {
  readonly reaction: ReactionId;
  readonly at: Point;
  /** Where the two elements start, with their colours. */
  readonly sources: readonly (readonly [Point, readonly string[]])[];
  /** Other cards on the table, for lightning to jump to. */
  readonly others: readonly Point[];
  /** 1 for a first reaction; longer chains go higher. */
  readonly power: number;
  /** 1 on a desktop table; smaller cards get smaller explosions. */
  readonly size: number;
}

/** One elemental explosion on the pixel canvas: charge, flash, cloud, and aftermath. */
export class Blast {
  private t = -CHARGE_S;
  private readonly look: BlastLook;
  private readonly scale: number;
  private puffs: Puff[] = [];
  private bits: Bit[] = [];
  private bolts: Bolt[] = [];
  private spikes: Spike[] = [];
  private bubbles: Bubble[] = [];
  private readonly waves: Wave[];

  constructor(private readonly spec: BlastSpec) {
    const look = BLAST_LOOKS[spec.reaction];
    const { size } = spec;
    const scale = Math.min(1.7, 0.85 + spec.power * 0.2) * size;
    // Counts follow the chain, never the screen, so a small blast is just as dense.
    const amount = scale / size;
    this.look = look;
    this.scale = scale;
    const [x, y] = spec.at;

    this.cloud(spec.at, scale, 0);
    for (let i = 0; i < look.smokeCount * amount * 0.6; i += 1) {
      const angle = rand(0, TAU);
      const stem = look.mushroom && i % 3 === 0;
      const speed = (stem ? 0.15 : rand(0.35, 1)) * look.smokeReach * scale * 4;
      this.puffs.push({
        x: x + rand(-8, 8), y: y + rand(-6, 6), vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed * (look.mushroom ? 0.3 : 0.7),
        rise: look.smokeRise * size * (stem ? rand(0, 0.8) : rand(0.8, 1.2)), drag: 4, r: rand(15, 24) * (stem ? 0.75 : 1) * scale, at: rand(0.08, 0.24),
        span: look.smokeSpan * rand(0.65, 1), shades: look.smoke,
      });
    }
    for (let i = 0; i < (look.pops ?? 0) * Math.min(1.5, amount); i += 1) {
      const angle = rand(0, TAU);
      const far = rand(44, 74) * scale;
      this.cloud([x + Math.cos(angle) * far, y + Math.sin(angle) * far * 0.7], 0.42 * size, 0.13 + i * 0.07);
    }
    for (let i = 0; i < look.bits.count * amount * 0.6; i += 1) {
      const angle = rand(0, TAU);
      const speed = look.bits.speed * rand(0.35, 1) * (0.8 + amount * 0.25) * size;
      this.bits.push({
        x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - look.bits.gravity * 0.22, gravity: look.bits.gravity,
        size: look.bits.kind === "drop" ? rand(5, 9) : rand(4, 7), at: rand(0, 0.05), span: rand(0.4, 0.95),
        color: pick(look.bits.colors), kind: look.bits.kind,
      });
    }
    if (look.bolts) {
      for (let i = 0; i < look.bolts.count; i += 1) {
        const angle = (i / look.bolts.count) * TAU + rand(-0.25, 0.25);
        const far = look.bolts.reach * scale * rand(0.65, 1);
        this.bolt(spec.at, [x + Math.cos(angle) * far, y + Math.sin(angle) * far], 3, rand(0, 0.12), rand(0.16, 0.3));
      }
    }
    if (look.strike) {
      this.bolt([x + rand(-40, 40), 0], spec.at, 6, 0, 0.3);
      this.bolt([x + rand(-70, 70), 0], spec.at, 3, 0.09, 0.2);
      spec.others.forEach((other, index) => this.bolt(spec.at, other, 3, 0.05 + index * 0.05, 0.3));
    }
    for (let i = 0; i < (look.spikes ?? 0); i += 1) {
      this.spikes.push({ angle: (i / look.spikes!) * TAU + rand(-0.16, 0.16), length: rand(46, 88) * scale, width: rand(10, 17) * scale, at: rand(0, 0.05), broken: false });
    }
    for (let i = 0; i < (look.bubbles ?? 0) * amount; i += 1) {
      this.bubbles.push({ x: x + rand(-56, 56) * scale, y: y + rand(-14, 32) * scale, r: rand(3, 8), at: rand(0.18, 0.55), span: rand(0.25, 0.5) });
    }
    this.waves = [
      { reach: 104 * scale, at: 0, span: 0.32, width: 11 * size, color: "#ffffff" },
      { reach: 128 * scale, at: 0.05, span: 0.4, width: 7 * size, color: look.flash },
    ];
  }

  private cloud([x, y]: Point, size: number, at: number): void {
    const { fire, fireReach } = this.look;
    const count = size > 0.45 ? 18 : 12;
    for (let i = 0; i < count; i += 1) {
      const angle = (i / count) * TAU + rand(-0.3, 0.3);
      const speed = i % 3 === 0 ? 0 : fireReach * size * rand(5, 8);
      this.puffs.push({
        x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, rise: 14, drag: 8,
        r: (i % 3 === 0 ? rand(20, 28) : rand(12, 20)) * size, at: at + rand(0, 0.05), span: rand(0.3, 0.5), shades: fire,
      });
    }
  }

  private bolt(from: Point, to: Point, width: number, at: number, span: number): void {
    this.bolts.push({ from, to, width, at, span, colors: this.look.bolts!.colors, shape: jagged(from, to), reshape: at + 0.05 });
  }

  /** Advances and draws one frame. Returns false once nothing is left. */
  draw(ctx: CanvasRenderingContext2D, dt: number): boolean {
    this.t += dt;
    const { t, look, scale, spec: { at: [x, y] } } = this;
    ctx.globalAlpha = 1;
    if (t < 0) {
      this.drawCharge(ctx, 1 + t / CHARGE_S);
      return true;
    }

    if (t < 0.14) {
      ctx.globalAlpha = 0.17 * (1 - t / 0.14);
      ctx.fillStyle = look.flash;
      ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
      ctx.globalAlpha = 1;
    }
    this.drawBolts(ctx);
    this.drawWaves(ctx);
    this.drawSpikes(ctx);
    this.drawBits(ctx, dt);
    this.drawPuffs(ctx, dt);
    if (t < 0.07) this.drawFlash(ctx, t / 0.07, [x, y], scale);
    this.drawBubbles(ctx);
    ctx.globalAlpha = 1;
    return this.puffs.length + this.bits.length + this.bolts.length + this.spikes.length + this.bubbles.length > 0;
  }

  private drawCharge(ctx: CanvasRenderingContext2D, progress: number): void {
    const { at: [x, y], sources } = this.spec;
    const near = progress * progress;
    sources.forEach(([[sx, sy], colors], index) => {
      for (let tail = 3; tail >= 0; tail -= 1) {
        const k = Math.max(0, near - tail * 0.13);
        const swirl = Math.sin(k * Math.PI) * (index ? 12 : -12);
        ctx.fillStyle = colors[Math.min(colors.length - 1, tail)];
        disc(ctx, sx + (x - sx) * k, sy + (y - sy) * k + swirl, (9 - tail * 1.8) * this.scale);
      }
    });
    ctx.fillStyle = this.look.flash;
    for (let i = 0; i < 12; i += 1) {
      const angle = (i / 12) * TAU + 0.2;
      const far = (1 - near) * 58 * this.scale + 8;
      line(ctx, [x + Math.cos(angle) * far, y + Math.sin(angle) * far], [x + Math.cos(angle) * (far + 11), y + Math.sin(angle) * (far + 11)], 1);
    }
  }

  private drawFlash(ctx: CanvasRenderingContext2D, k: number, [x, y]: Point, scale: number): void {
    ctx.fillStyle = "#ffffff";
    disc(ctx, x, y, (28 + k * 20) * scale);
    for (let i = 0; i < 8; i += 1) {
      const angle = (i / 8) * TAU + 0.12;
      const far = (i % 2 ? 78 : 128) * scale * (0.6 + k * 0.4);
      line(ctx, [x, y], [x + Math.cos(angle) * far, y + Math.sin(angle) * far * 0.8], 17 * scale, 1);
    }
  }

  private drawWaves(ctx: CanvasRenderingContext2D): void {
    const [x, y] = this.spec.at;
    for (const { reach, at, span, width, color } of this.waves) {
      const k = (this.t - at) / span;
      if (k < 0 || k >= 1) continue;
      const radius = reach * (1 - (1 - k) ** 3);
      const size = Math.max(1, Math.round(width * (1 - k) ** 1.4));
      const dots = Math.ceil((radius * TAU) / Math.max(1, size * 0.6));
      ctx.fillStyle = color;
      for (let i = 0; i < dots; i += 1) {
        const angle = (i / dots) * TAU;
        // The front opens into four clean arcs as it runs out of force.
        if (Math.sin(angle * 4 + reach) < k * 2.6 - 1.9) continue;
        ctx.fillRect(Math.round(x + Math.cos(angle) * radius - size / 2), Math.round(y + Math.sin(angle) * radius * 0.82 - size / 2), size, size);
      }
    }
  }

  private drawPuffs(ctx: CanvasRenderingContext2D, dt: number): void {
    this.puffs = this.puffs.filter((puff) => this.t < puff.at + puff.span);
    const shown = this.puffs.filter((puff) => this.t >= puff.at).map((puff) => {
      const slow = Math.exp(-puff.drag * dt);
      puff.vx *= slow;
      puff.vy *= slow;
      puff.x += puff.vx * dt;
      puff.y += (puff.vy - puff.rise) * dt;
      const k = (this.t - puff.at) / puff.span;
      const r = puff.r * (k < 0.2 ? 0.5 + 2.5 * k : 1 - ((k - 0.2) / 0.8) ** 1.7);
      return { puff, r, shade: puff.shades[Math.min(puff.shades.length - 1, Math.floor(k * puff.shades.length))] };
    });
    // Smoke first, so the fire stays in front of it.
    shown.sort((a, b) => Number(a.puff.shades === this.look.fire) - Number(b.puff.shades === this.look.fire));
    drawCloud(ctx, shown.map(({ puff: { x, y }, r, shade }) => ({ x, y, r, shade })));
  }

  private drawBits(ctx: CanvasRenderingContext2D, dt: number): void {
    this.bits = this.bits.filter((bit) => this.t < bit.at + bit.span);
    for (const bit of this.bits) {
      if (this.t < bit.at) continue;
      const slow = Math.exp(-1.6 * dt);
      bit.vx *= slow;
      bit.vy = bit.vy * slow + bit.gravity * dt;
      bit.x += bit.vx * dt;
      bit.y += bit.vy * dt;
      const k = (this.t - bit.at) / bit.span;
      const size = Math.max(1, bit.size * (1 - k ** 1.6));
      const trail = bit.kind === "spark" ? 0.05 : bit.kind === "shard" ? 0.035 : 0.018;
      ctx.fillStyle = bit.color;
      line(ctx, [bit.x, bit.y], [bit.x - bit.vx * trail, bit.y - bit.vy * trail], size, 1);
    }
  }

  private drawBolts(ctx: CanvasRenderingContext2D): void {
    this.bolts = this.bolts.filter((bolt) => this.t < bolt.at + bolt.span);
    for (const bolt of this.bolts) {
      if (this.t < bolt.at) continue;
      if (this.t > bolt.reshape) {
        bolt.shape = jagged(bolt.from, bolt.to);
        bolt.reshape = this.t + 0.05;
      }
      const fade = 1 - (this.t - bolt.at) / bolt.span;
      for (const [color, width] of [[bolt.colors[0], bolt.width + 2], [bolt.colors[1], bolt.width - 1]] as const) {
        ctx.fillStyle = color;
        for (let i = 1; i < bolt.shape.length; i += 1) line(ctx, bolt.shape[i - 1], bolt.shape[i], width * (0.4 + fade * 0.6));
      }
    }
  }

  private drawSpikes(ctx: CanvasRenderingContext2D): void {
    const [x, y] = this.spec.at;
    for (const spike of this.spikes) {
      const age = this.t - spike.at;
      if (age < 0) continue;
      const grown = Math.min(1, age / 0.09);
      const length = spike.length * (1 - (1 - grown) ** 3);
      const [cos, sin] = [Math.cos(spike.angle), Math.sin(spike.angle)];
      const tip: Point = [x + cos * length, y + sin * length];
      const side = (offset: number): Point => [x - sin * offset, y + cos * offset];
      ctx.fillStyle = "#24808c";
      line(ctx, side(0), tip, spike.width + 2, 1);
      ctx.fillStyle = "#3fc8b0";
      line(ctx, side(0), tip, spike.width, 1);
      ctx.fillStyle = "#d8fff4";
      line(ctx, side(-spike.width * 0.2), tip, spike.width * 0.4, 1);
      if (age >= SPIKE_BREAK_S) {
        spike.broken = true;
        for (let i = 1; i <= 4; i += 1) {
          const at = (length * i) / 4;
          this.bits.push({
            x: x + cos * at, y: y + sin * at, vx: cos * rand(60, 190) + rand(-40, 40), vy: sin * rand(60, 190) - rand(10, 70), gravity: 300,
            size: rand(2, 5), at: this.t, span: rand(0.35, 0.7), color: pick(this.look.bits.colors), kind: "shard",
          });
        }
      }
    }
    this.spikes = this.spikes.filter(({ broken }) => !broken);
  }

  private drawBubbles(ctx: CanvasRenderingContext2D): void {
    this.bubbles = this.bubbles.filter((bubble) => this.t < bubble.at + bubble.span);
    for (const { x, y, r, at, span } of this.bubbles) {
      const k = (this.t - at) / span;
      if (k < 0) continue;
      const top = y - k * 20;
      if (k > 0.8) {
        ctx.fillStyle = this.look.flash;
        for (let i = 0; i < 6; i += 1) ctx.fillRect(Math.round(x + Math.cos((i / 6) * TAU) * r * 1.6), Math.round(top + Math.sin((i / 6) * TAU) * r * 1.6), 2, 2);
        continue;
      }
      const size = r * Math.min(1, k * 3);
      ctx.fillStyle = "#2f8a4c";
      disc(ctx, x, top, size + 1);
      ctx.fillStyle = "#a6f04a";
      disc(ctx, x, top, size);
      ctx.fillStyle = "#f6ffd0";
      ctx.fillRect(Math.round(x - size * 0.5), Math.round(top - size * 0.5), 2, 2);
    }
  }
}
