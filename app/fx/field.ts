import { boxOf } from "./flights";
import type { FxMotion } from "./themes";

/**
 * Effects that take over the whole screen: a strong core does not flash over
 * its own picture. The effect bursts over everything, cards and panels too,
 * then falls back behind them and burns out there. Each motion is a painter on
 * a canvas of large pixels.
 */
const STEP_MS = 1000 / 24;
const TAU = Math.PI * 2;

interface Brush {
  readonly ctx: CanvasRenderingContext2D;
  readonly w: number;
  readonly h: number;
  readonly colors: readonly string[];
}

/** `t` runs from 0 to 1; `force` swells to 1 and dies away again. */
type Painter = (t: number, force: number) => void;

const rand = (lo: number, hi: number) => lo + Math.random() * (hi - lo);
const pick = <T,>(items: readonly T[]): T => items[Math.floor(Math.random() * items.length)];
const many = <T,>(count: number, make: (index: number) => T): readonly T[] => Array.from({ length: count }, (_, index) => make(index));

function line({ ctx }: Brush, ax: number, ay: number, bx: number, by: number, width: number): void {
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(bx - ax), Math.abs(by - ay))));
  for (let i = 0; i <= steps; i += 1) ctx.fillRect(Math.round(ax + ((bx - ax) * i) / steps - width / 2), Math.round(ay + ((by - ay) * i) / steps - width / 2), width, width);
}

/** Tongues of fire along the lower edge, hottest inside. `reach` is their share of the height. */
function blaze({ ctx, w, h, colors }: Brush, t: number, force: number, reach: number): void {
  const cell = 2;
  colors.slice().reverse().forEach((color, layer) => {
    ctx.fillStyle = color;
    for (let x = 0; x < w; x += cell) {
      const lick = 0.55 + 0.24 * Math.sin(x * 0.11 + t * 13) + 0.2 * Math.sin(x * 0.27 - t * 19) + 0.08;
      const height = Math.round((h * reach * force * lick * (1 - layer * 0.23)) / cell) * cell;
      ctx.fillRect(x, h - height, cell, height);
    }
  });
}

/** The table catches fire. */
function flame(brush: Brush): Painter {
  const { ctx, w, h, colors } = brush;
  const embers = many(26, () => ({ x: rand(0, w), at: rand(0, 1), speed: rand(1, 2.2), sway: rand(2, 7) }));
  return (t, force) => {
    blaze(brush, t, force, 0.92);
    for (const { x, at, speed, sway } of embers) {
      const rise = (at + t * speed) % 1;
      ctx.fillStyle = colors[Math.floor(rise * colors.length)];
      if (force > rise * 0.8) ctx.fillRect(Math.round(x + Math.sin(rise * 9 + at * 6) * sway), Math.round(h * (1 - rise)), rise < 0.6 ? 4 : 2, rise < 0.6 ? 4 : 2);
    }
  };
}

/** Hammer blows: a glowing floor and fountains of sparks. */
function sparks(brush: Brush): Painter {
  const { ctx, w, h, colors } = brush;
  const bits = many(64, () => ({ x: rand(0.1, 0.9) * w, vx: rand(-0.6, 0.6) * w, vy: rand(1.2, 2.4) * h, at: Math.floor(rand(0, 3)) * 0.2, size: Math.round(rand(2, 5)) }));
  return (t, force) => {
    blaze(brush, t, force, 0.3);
    for (const { x, vx, vy, at, size } of bits) {
      const age = (t - at) * 1.5;
      if (age < 0) continue;
      ctx.fillStyle = colors[Math.min(3, Math.floor(age * 4))];
      ctx.fillRect(Math.round(x + vx * age), Math.round(h - vy * age + 1.9 * h * age * age), size, size);
    }
  };
}

/** Lightning strikes down across the field. */
function zap(brush: Brush): Painter {
  const { ctx, w, h, colors } = brush;
  let tick = 0;
  let bolts: readonly (readonly (readonly [number, number])[])[] = [];
  const bolt = (x: number, y: number, reach: number) => {
    const points: [number, number][] = [[x, y]];
    while (points[points.length - 1][1] < reach) {
      const [px, py] = points[points.length - 1];
      points.push([px + rand(-9, 9), py + rand(5, 11)]);
    }
    return points;
  };
  return (_, force) => {
    if (tick % 4 === 0) {
      bolts = many(Math.round(1 + force * 4), () => bolt(rand(0.05, 0.95) * w, 0, h)).flatMap((main) => {
        const fork = pick(main);
        return [main, bolt(fork[0], fork[1], Math.min(h, fork[1] + h * 0.35))];
      });
      ctx.fillStyle = colors[1];
      ctx.globalAlpha = 0.22 * force;
      ctx.fillRect(0, 0, w, h);
      ctx.globalAlpha = 1;
    }
    for (const [width, color] of [[5, colors[2]], [3, colors[1]], [1, colors[0]]] as const) {
      ctx.fillStyle = color;
      for (const points of bolts) for (let i = 1; i < points.length; i += 1) line(brush, ...points[i - 1], ...points[i], tick % 4 > 1 ? Math.min(2, width) : width);
    }
    tick += 1;
  };
}

/** Slime hangs down from the upper edge and gathers in a bubbling puddle below. */
function drip({ ctx, w, h, colors }: Brush): Painter {
  const runs = many(Math.ceil(w / 11), () => ({ x: rand(0, w), half: Math.round(rand(2, 6)), reach: rand(0.12, 0.8) ** 1.3, late: rand(0, 0.35) }));
  const bubbles = many(26, () => ({ x: rand(0, w), at: rand(0, 0.8), size: Math.round(rand(3, 9)) }));
  const [glint, lit, body] = colors;
  const deep = "#14703f";
  const disc = (x: number, y: number, r: number) => {
    for (let dy = -r; dy <= r; dy += 1) {
      const half = Math.round(Math.sqrt(r * r - dy * dy));
      ctx.fillRect(Math.round(x) - half, Math.round(y) + dy, half * 2 + 1, 1);
    }
  };
  return (t, force) => {
    for (const [inset, color] of [[0, body], [2, lit]] as const) {
      ctx.fillStyle = color;
      for (let x = 0; x < w; x += 1) {
        const hang = h * force * (0.1 + 0.035 * Math.sin(x * 0.09 + 1) + 0.03 * Math.sin(x * 0.23 + t * 3)) - inset * 2;
        if (hang > 0) ctx.fillRect(x, 0, 1, Math.round(hang));
      }
      for (const { x, half, reach, late } of runs) {
        const length = Math.round(h * reach * Math.max(0, force - late) * 1.5);
        const r = half - inset;
        if (length < 1 || r < 0) continue;
        // A thin neck above a heavy drop.
        const neck = Math.max(0, r - 1);
        ctx.fillRect(Math.round(x) - neck, 0, neck * 2 + 1, length);
        disc(x, length, r + 1);
      }
    }
    const surface = (x: number) => h - h * force * 0.24 + Math.sin(x / 11 + t * 9) * 2.5 + Math.sin(x / 5 - t * 7) * 1.2;
    for (const [sink, color] of [[0, glint], [2, lit], [5, body], [h * 0.12, deep]] as const) {
      ctx.fillStyle = color;
      for (let x = 0; x < w; x += 1) {
        const top = Math.round(surface(x) + sink);
        if (top < h) ctx.fillRect(x, top, 1, h - top);
      }
    }
    for (const { x, at, size } of bubbles) {
      const age = (t - at) / 0.18;
      if (age < 0 || age > 1 || force < 0.4) continue;
      const y = surface(x) + size * (1 - age * 1.6);
      ctx.fillStyle = body;
      disc(x, y, Math.round(size * Math.min(1, age * 2)));
      ctx.fillStyle = glint;
      ctx.fillRect(Math.round(x - size * 0.4), Math.round(y - size * 0.5), 2, 2);
    }
  };
}

/** Ice crystals grow in from every edge. */
function shard({ ctx, w, h, colors }: Brush): Painter {
  const crystals = many(44, (index) => {
    const along = (index >> 2) / 11 + rand(-0.03, 0.03);
    return { side: index % 4, along, length: rand(0.14, 0.46) * h, base: rand(12, 22), lean: rand(-0.35, 0.35), tone: index % 3 };
  });
  return (_, force) => {
    for (const { side, along, length, base, lean, tone } of crystals) {
      const reach = Math.round(length * force);
      const flat = side > 1;
      for (let depth = 0; depth < reach; depth += 1) {
        const half = Math.max(1, Math.round((base * (1 - depth / length)) / 2));
        const middle = Math.round(along * (flat ? h : w) + depth * lean);
        const edge = side % 2 ? (flat ? w : h) - 1 - depth : depth;
        // One lit and one shaded facet.
        for (const [from, color] of [[middle - half, colors[tone]], [middle, colors[Math.min(3, tone + 1)]]] as const) {
          ctx.fillStyle = color;
          if (flat) ctx.fillRect(edge, from, 1, half);
          else ctx.fillRect(from, edge, half, 1);
        }
      }
    }
  };
}

/** Coins rain over the whole table. */
function coin({ ctx, w, h, colors }: Brush): Painter {
  const coins = many(110, () => ({ x: rand(0, w), at: rand(-0.1, 0.6), speed: rand(1.9, 3), spin: rand(14, 26), size: Math.round(rand(8, 13)) }));
  return (t) => {
    for (const { x, at, speed, spin, size } of coins) {
      const age = t - at;
      if (age < 0) continue;
      const width = Math.max(1, Math.round(size * Math.abs(Math.cos(age * spin))));
      const y = Math.round(age * speed * h) - size;
      // A round coin turning on its edge: a dark rim, a bright face, and a slot in it when it faces us.
      const oval = (inset: number, color: string) => {
        const [half, tall] = [width / 2 - inset, size / 2 - inset];
        if (half <= 0) return;
        ctx.fillStyle = color;
        for (let row = 0; row < size - inset * 2; row += 1) {
          const reach = Math.max(1, Math.round(half * Math.sqrt(Math.max(0, 1 - ((row + 0.5 - tall) / tall) ** 2))));
          ctx.fillRect(Math.round(x) - reach, y + inset + row, reach * 2, 1);
        }
      };
      oval(0, colors[2]);
      oval(1, colors[1]);
      if (width > size * 0.6) {
        ctx.fillStyle = colors[0];
        ctx.fillRect(Math.round(x) - 1, y + Math.round(size * 0.3), 2, Math.round(size * 0.4));
      }
    }
  };
}

/** A black star opens and drags the light into itself. */
function implode({ ctx, w, h, colors }: Brush): Painter {
  const dust = many(80, () => ({ angle: rand(0, TAU), reach: rand(0.3, 1.1), speed: rand(1.5, 4), color: pick(colors.slice(0, 3)) }));
  return (t, force) => {
    const [cx, cy] = [w / 2, h / 2];
    const core = h * 0.3 * force;
    for (const [grow, color, alpha] of [[2.2, colors[2], 0.35], [1.35, colors[1], 0.7], [1, "#261c4a", 1]] as const) {
      ctx.fillStyle = color;
      ctx.globalAlpha = alpha * force;
      const radius = core * grow;
      for (let y = -radius; y <= radius; y += 1) {
        const half = Math.sqrt(Math.max(0, radius * radius - y * y)) * 1.5;
        ctx.fillRect(Math.round(cx - half), Math.round(cy + y), Math.round(half * 2), 1);
      }
    }
    ctx.globalAlpha = 1;
    for (const { angle, reach, speed, color } of dust) {
      const left = (reach - t * speed * 0.6) % 1.1;
      const distance = (left < 0 ? left + 1.1 : left) * w * 0.6;
      if (distance < core) continue;
      const turned = angle + 26 / (distance + 9) + t * 2;
      ctx.fillStyle = color;
      ctx.fillRect(Math.round(cx + Math.cos(turned) * distance), Math.round(cy + Math.sin(turned) * distance * 0.66), 4, 2);
    }
  };
}

/** All four elements sweep across in bands. */
function rainbow({ ctx, w, h, colors }: Brush): Painter {
  const band = Math.ceil(w * 0.09);
  return (t) => {
    const front = t * (w + h + band * colors.length * 2);
    colors.forEach((color, index) => {
      ctx.fillStyle = color;
      for (const lead of [0, colors.length + 1]) {
        const at = front - (index + lead) * band;
        ctx.globalAlpha = 0.6;
        for (let y = 0; y < h; y += 1) {
          ctx.fillRect(Math.round(at - y), y, band, 1);
        }
      }
    });
    ctx.globalAlpha = 1;
  };
}

/** Conductors light up over the board. */
function circuit(brush: Brush): Painter {
  const { ctx, w, h, colors } = brush;
  const traces = many(16, (index) => {
    const points: [number, number][] = [[index % 2 ? 0 : w, Math.round(rand(0, h))]];
    for (let turn = 0; turn < 7; turn += 1) {
      const [x, y] = points[points.length - 1];
      points.push(turn % 2 ? [x, Math.max(1, Math.min(h - 2, y + Math.round(rand(-18, 18))))] : [x + Math.round(rand(10, 30)) * (index % 2 ? 1 : -1), y]);
    }
    return { points, color: pick(colors) };
  });
  return (t, force) => {
    for (const { points, color } of traces) {
      const shown = Math.min(1, t * 2.4) * (points.length - 1);
      ctx.fillStyle = color;
      ctx.globalAlpha = Math.min(1, force * 1.2);
      for (let i = 0; i < Math.floor(shown); i += 1) line(brush, ...points[i], ...points[i + 1], 2);
      const [x, y] = points[Math.floor(shown)];
      ctx.fillStyle = colors[0];
      ctx.fillRect(x - 2, y - 2, 5, 5);
    }
    ctx.globalAlpha = 1;
  };
}

/** Four long cuts through the table. */
function slash({ ctx, w, h, colors }: Brush): Painter {
  const cuts = many(4, (index) => ({ y: h * (0.2 + index * 0.2), tilt: (index % 2 ? 1 : -1) * rand(0.2, 0.5), at: index * 0.13 }));
  return (t) => {
    for (const { y, tilt, at } of cuts) {
      const age = (t - at) / 0.4;
      if (age < 0 || age > 1) continue;
      const [tail, head] = [Math.max(0, age * 1.8 - 0.8) * w, Math.min(1, age * 2.6) * w];
      for (let x = tail; x < head; x += 1) {
        const thick = Math.max(1, Math.round(16 * (1 - age) * Math.sin((Math.PI * x) / w)));
        const middle = y + (x - w / 2) * tilt;
        ctx.fillStyle = colors[2];
        ctx.fillRect(Math.round(x), Math.round(middle - thick / 2) - 1, 1, thick + 2);
        ctx.fillStyle = colors[0];
        ctx.fillRect(Math.round(x), Math.round(middle - thick / 2), 1, thick);
      }
    }
  };
}

/** The table floods. */
function wave({ ctx, w, h, colors }: Brush): Painter {
  return (t, force) => {
    for (const [index, color] of [colors[2], colors[1]].entries()) {
      for (let x = 0; x < w; x += 1) {
        const top = Math.round(h - h * force * (0.62 - index * 0.2) + Math.sin(x / 9 + t * 22 + index * 2) * 4 + Math.sin(x / 4 - t * 15) * 2);
        ctx.fillStyle = color;
        ctx.globalAlpha = 0.6;
        ctx.fillRect(x, top, 1, h - top);
        ctx.fillStyle = colors[0];
        ctx.globalAlpha = 0.9;
        ctx.fillRect(x, top, 1, 2);
      }
    }
    ctx.globalAlpha = 1;
  };
}

/** Pages whirl across. */
function sheets({ ctx, w, h, colors }: Brush): Painter {
  const pages = many(48, () => ({ x: rand(-0.6, 0.8) * w, y: rand(0.2, 1.3) * h, vx: rand(0.5, 1) * w, vy: rand(-1.1, -0.4) * h, spin: rand(6, 14), size: Math.round(rand(11, 18)), color: pick(colors) }));
  return (t) => {
    for (const { x, y, vx, vy, spin, size, color } of pages) {
      const width = Math.max(1, Math.round(size * Math.abs(Math.cos(t * spin))));
      const [px, py] = [Math.round(x + vx * t), Math.round(y + vy * t + Math.sin(t * spin) * 5)];
      ctx.fillStyle = color;
      ctx.fillRect(px, py, width, Math.round(size * 1.35));
      if (width < 6) continue;
      ctx.fillStyle = "#7d6238";
      for (let row = 4; row < size; row += 4) ctx.fillRect(px + 2, py + row, width - 4, 1);
    }
  };
}

const PAINTERS: Readonly<Record<FxMotion, (brush: Brush) => Painter>> = {
  flame, sparks, zap, drip, shard, coin, implode, rainbow, circuit, slash, wave, sheets,
};

/** How strongly the effect covers the cards at `t`: at once, for a moment, then gone. */
const cover = (t: number) => Math.max(0, Math.min(1, t / 0.05, (0.62 - t) / 0.24));

/** Plays one effect behind the screen and, for its first moment, over it. */
export function castField(back: HTMLElement, front: HTMLElement, motion: FxMotion, colors: readonly string[], duration: number, strength: number): void {
  const pixel = Math.max(3, Math.round(back.clientWidth / 260));
  const [behind, over] = [back, front].map((host) => {
    const canvas = document.createElement("canvas");
    canvas.className = "fx-field";
    canvas.width = Math.ceil(back.clientWidth / pixel);
    canvas.height = Math.ceil(back.clientHeight / pixel);
    host.append(canvas);
    return canvas;
  });
  const [ctx, overCtx] = [behind.getContext("2d"), over.getContext("2d")];
  const { width: w, height: h } = behind;
  const end = () => [behind, over].forEach((canvas) => canvas.remove());
  if (!ctx || !overCtx || !w || !h) return end();
  const paint = PAINTERS[motion]({ ctx, w, h, colors });
  // The running score stays in plain sight while the burst covers everything else.
  const kept = [...document.querySelectorAll(".rg-output, .rg-mix")].map((element) => {
    const { x, y, width, height } = boxOf(element);
    return [Math.floor(x / pixel), Math.floor(y / pixel), Math.ceil(width / pixel) + 1, Math.ceil(height / pixel) + 1] as const;
  });
  const started = performance.now();
  let drawn = 0;
  const frame = (now: number) => {
    const t = Math.max(0, now - started) / duration;
    if (t >= 1 || !behind.isConnected) return end();
    if (now - drawn >= STEP_MS) {
      drawn = now;
      ctx.clearRect(0, 0, w, h);
      paint(t, Math.min(1, t / 0.14, (1 - t) / 0.35) * strength);
      behind.style.opacity = String(Math.min(1, (1 - t) / 0.2) * strength);
      over.style.opacity = String(cover(t) * (0.55 + strength * 0.37));
      if (cover(t) > 0) {
        overCtx.clearRect(0, 0, w, h);
        overCtx.drawImage(behind, 0, 0);
        // The whole screen takes the colour while the burst is at its height.
        overCtx.globalCompositeOperation = "destination-over";
        overCtx.globalAlpha = 0.34;
        overCtx.fillStyle = colors[2];
        overCtx.fillRect(0, 0, w, h);
        overCtx.globalAlpha = 1;
        overCtx.globalCompositeOperation = "source-over";
        for (const area of kept) overCtx.clearRect(...area);
      }
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
