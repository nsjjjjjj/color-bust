import { disc, drawCloud, rand, type Shade, type Shaded } from "./blast";
import { STEAM, hoop } from "./particles";

/**
 * The reactor goes up: for a blink everything is drawn into the core, then a
 * ball of fire bursts out of it, plates and gears fly across the table, and
 * steam rolls over what is left. Painted in large pixels around the numbers.
 */
const TAU = Math.PI * 2;
/** The blink before the blast. */
export const IMPLODE_MS = 140;

const FIRE: readonly Shade[] = [
  ["#ffcf4a", "#fff6d8", "#ffffff"],
  ["#ff8a1f", "#ffd247", "#fff6d8"],
  ["#d9401a", "#ff8a1f", "#ffd247"],
  ["#962c1e", "#d9401a", "#ff8a1f"],
];
/** Outline, body, and lit face of the scrap: brass, copper, and steel. */
const METALS: readonly Shade[] = [["#53300f", "#dc9d35", "#ffe08a"], ["#571f16", "#cf5f35", "#ffa878"], ["#2b3c50", "#86a0b5", "#dfebf0"]];

type Point = readonly [x: number, y: number];
interface Puff { x: number; y: number; vx: number; vy: number; readonly rise: number; readonly drag: number; readonly r: number; readonly at: number; readonly span: number; readonly shades: readonly Shade[] }
interface Scrap { x: number; y: number; vx: number; vy: number; turn: number; readonly spin: number; readonly size: number; readonly metal: Shade; readonly outline: readonly Point[]; readonly hole: readonly Point[] | null; smoke: number }

const around = (corners: number, radius: (index: number) => number): Point[] =>
  Array.from({ length: corners }, (_, index) => [Math.cos((index / corners) * TAU) * radius(index), Math.sin((index / corners) * TAU) * radius(index)]);
const GEAR = around(32, (index) => (index % 4 < 2 ? 1 : 0.74));
const GEAR_FACE = around(16, () => 0.92);
const GEAR_HOLE = around(8, () => 0.3);
const PLATE: readonly Point[] = [[-1, -0.6], [0.7, -0.75], [1, 0.1], [0.45, 0.35], [0.6, 0.7], [-0.85, 0.6]];
const PIPE: readonly Point[] = [[-1.2, -0.3], [1.2, -0.3], [1.2, 0.3], [-1.2, 0.3]];

/** Fills between the edges row by row, so a turned piece keeps square pixels; a second loop cuts a hole. */
function fillLoops(ctx: CanvasRenderingContext2D, loops: readonly (readonly Point[])[]): void {
  const ys = loops[0].map(([, y]) => y);
  for (let y = Math.floor(Math.min(...ys)); y <= Math.max(...ys); y += 1) {
    const cuts: number[] = [];
    for (const loop of loops) {
      loop.forEach(([ax, ay], index) => {
        const [bx, by] = loop[(index + 1) % loop.length];
        if (ay <= y + 0.5 !== by <= y + 0.5) cuts.push(ax + ((y + 0.5 - ay) / (by - ay)) * (bx - ax));
      });
    }
    cuts.sort((a, b) => a - b);
    for (let i = 0; i + 1 < cuts.length; i += 2) {
      const left = Math.round(cuts[i]);
      ctx.fillRect(left, y, Math.max(1, Math.round(cuts[i + 1]) - left), 1);
    }
  }
}

/** `at` and the boxes in `kept`, which stay in plain sight, are in CSS pixels of the host; `level` runs from 1 to 3. Returns a way to end it early. */
export function playMeltdown(host: HTMLElement, at: Point, kept: readonly { x: number; y: number; width: number; height: number }[], level: number): () => void {
  const pixel = Math.max(2, Math.round(host.clientWidth / 340));
  const canvas = document.createElement("canvas");
  canvas.className = "fx-field";
  canvas.width = Math.ceil(host.clientWidth / pixel);
  canvas.height = Math.ceil(host.clientHeight / pixel);
  const ctx = canvas.getContext("2d");
  if (!ctx) return () => undefined;
  host.append(canvas);

  const { width: w, height: h } = canvas;
  const [x, y] = [at[0] / pixel, at[1] / pixel];
  const far = Math.hypot(w, h);
  /** How far the fire reaches. */
  const reach = h * (0.62 + level * 0.2);
  const puffs: Puff[] = [];
  const add = ([px, py]: Point, angle: number, distance: number, r: number, from: number, span: number, shades: readonly Shade[], rise: number) => {
    const drag = shades === FIRE ? 7 : 2.6;
    puffs.push({ x: px, y: py, vx: Math.cos(angle) * distance * drag, vy: Math.sin(angle) * distance * drag * 0.86, rise, drag, r, at: from, span, shades });
  };
  const fireball = (from: Point, size: number, time: number) => {
    const count = Math.round(16 + size / 6);
    for (let i = 0; i < count; i += 1) {
      const inner = i % 3 === 0;
      add(from, (i / count) * TAU + rand(-0.25, 0.25), size * (inner ? rand(0, 0.4) : rand(0.5, 0.95)), size * (inner ? rand(0.3, 0.38) : rand(0.17, 0.27)), time + rand(0, 0.06), rand(0.65, 1.1), FIRE, 14);
    }
  };
  fireball([x, y], reach, 0);
  // The fire runs on along the pipes and blows out further off.
  const pops = (level - 1) * 3;
  for (let i = 0; i < pops; i += 1) fireball([x + (w - x) * ((i + 1) / (pops + 0.6)), h * (i % 2 ? rand(0.2, 0.42) : rand(0.55, 0.8))], reach * rand(0.28, 0.42), 0.2 + i * 0.11);
  // Then the vessel lets its steam go.
  for (let i = 0; i < 6 + level * 3; i += 1) {
    const [from, turn, distance, time] = [[x + rand(-0.1, 0.5) * reach, y + rand(-0.4, 0.5) * reach] as const, rand(-1.1, 0.75), reach * rand(0.3, 1.2), rand(0.5, 0.95)];
    // Three together make a cloud; one alone looks like a ball.
    for (let part = 0; part < 3; part += 1) {
      add([from[0] + rand(-0.1, 0.1) * reach, from[1] + rand(-0.06, 0.06) * reach], turn + rand(-0.1, 0.1), distance * rand(0.92, 1.08), reach * rand(0.06, 0.13), time, rand(0.6, 0.95), STEAM, h * 0.12);
    }
  }
  const scraps = Array.from({ length: 9 + level * 6 }, (_, index): Scrap => {
    const angle = rand(-1.35, 0.7);
    const speed = far * rand(0.45, 1.15);
    return {
      x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - h * 0.35, turn: rand(0, TAU), spin: rand(-11, 11),
      size: h * rand(0.026, 0.055), metal: METALS[index % 3], outline: index % 3 === 0 ? GEAR : index % 3 === 1 ? PLATE : PIPE, hole: index % 3 === 0 ? GEAR_HOLE : null, smoke: 0,
    };
  });
  const streaks = Array.from({ length: 26 }, () => ({ turn: rand(0, TAU), from: rand(0.25, 0.8) * reach, length: rand(8, 20) }));

  const started = performance.now();
  let last = started;
  let frame = 0;
  const stop = () => {
    cancelAnimationFrame(frame);
    canvas.remove();
  };

  const implode = (k: number) => {
    ctx.globalAlpha = 0.55 * k;
    ctx.fillStyle = "#2a0d12";
    ctx.fillRect(0, 0, w, h);
    ctx.globalAlpha = 1;
    ctx.fillStyle = "#ffd98a";
    for (const { turn, from, length } of streaks) {
      const near = from * (1 - k) + 6;
      for (let i = 0; i < length * (1 - k) + 2; i += 1) ctx.fillRect(Math.round(x + Math.cos(turn) * (near + i)), Math.round(y + Math.sin(turn) * (near + i)), 2, 2);
    }
    ctx.fillStyle = "#fff6d8";
    disc(ctx, x, y, reach * 0.16 * (1 - k * 0.7));
  };

  const explode = (t: number, dt: number) => {
    if (t < 0.7) {
      ctx.globalAlpha = 0.42 * (1 - t / 0.7);
      ctx.fillStyle = "#ff6a1f";
      ctx.fillRect(0, 0, w, h);
      ctx.globalAlpha = 1;
    }
    for (let ring = 0; ring <= level; ring += 1) {
      const k = (t - ring * 0.12) / 0.6;
      if (k <= 0 || k >= 1) continue;
      ctx.fillStyle = ring % 2 ? "#ffb03a" : "#fff6d8";
      hoop(ctx, x, y, far * 0.85 * (1 - (1 - k) ** 2.4), Math.max(1, Math.round((1 - k) * (9 + level * 2))));
    }

    const clouds: { readonly fire: boolean; readonly puff: Shaded }[] = [];
    for (const puff of puffs) {
      const k = (t - puff.at) / puff.span;
      if (k < 0 || k >= 1) continue;
      const slow = Math.exp(-puff.drag * dt);
      puff.vx *= slow;
      puff.vy *= slow;
      puff.x += puff.vx * dt;
      puff.y += (puff.vy - puff.rise) * dt;
      clouds.push({ fire: puff.shades === FIRE, puff: {
        x: puff.x, y: puff.y, r: puff.r * (k < 0.2 ? 0.5 + 2.5 * k : 1 - ((k - 0.2) / 0.8) ** 2),
        shade: puff.shades[Math.min(puff.shades.length - 1, Math.floor(k * puff.shades.length))],
      } });
    }
    drawCloud(ctx, clouds.filter(({ fire }) => fire).map(({ puff }) => puff));
    drawCloud(ctx, clouds.filter(({ fire }) => !fire).map(({ puff }) => puff));

    for (const scrap of scraps) {
      if (scrap.y > h * 1.2 || scrap.x > w * 1.1) continue;
      scrap.vx *= Math.exp(-0.5 * dt);
      scrap.vy += h * 2.3 * dt;
      scrap.x += scrap.vx * dt;
      scrap.y += scrap.vy * dt;
      scrap.turn += scrap.spin * dt;
      // It burns on its way.
      if ((scrap.smoke -= dt) <= 0 && t < 0.7) {
        scrap.smoke = 0.03;
        puffs.push({ x: scrap.x, y: scrap.y, vx: 0, vy: 0, rise: 12, drag: 1, r: scrap.size * rand(0.55, 0.8), at: t, span: 0.26, shades: FIRE });
      }
      const place = (loop: readonly Point[], size: number, lift = 0): Point[] => loop.map(([px, py]) => [
        scrap.x + (px * Math.cos(scrap.turn) - py * Math.sin(scrap.turn)) * size, scrap.y - lift + (px * Math.sin(scrap.turn) + py * Math.cos(scrap.turn)) * size,
      ]);
      ([[scrap.size + 1.5, 0], [scrap.size, 0], [scrap.size * 0.62, scrap.size * 0.12]] as const).forEach(([size, lift], tone) => {
        ctx.fillStyle = scrap.metal[tone];
        const face = tone === 2 && scrap.hole ? GEAR_FACE : scrap.outline;
        fillLoops(ctx, scrap.hole ? [place(face, size, lift), place(scrap.hole, scrap.size)] : [place(face, size, lift)]);
      });
    }

    // One short flash, never a flicker.
    if (t < 0.13) {
      ctx.globalAlpha = 0.65 * (1 - t / 0.13);
      ctx.fillStyle = "#fff6d8";
      ctx.fillRect(0, 0, w, h);
      ctx.globalAlpha = 1;
    }
  };

  const tick = (now: number) => {
    const age = Math.max(0, now - started - IMPLODE_MS) / 1000;
    if (!canvas.isConnected || age > 2.1) return stop();
    frame = requestAnimationFrame(tick);
    const dt = Math.min(0.05, Math.max(0, now - last) / 1000);
    last = now;
    ctx.clearRect(0, 0, w, h);
    if (now - started < IMPLODE_MS) implode(Math.max(0, now - started) / IMPLODE_MS);
    else explode(age, dt);
    for (const box of kept) ctx.clearRect(Math.floor(box.x / pixel), Math.floor(box.y / pixel), Math.ceil(box.width / pixel) + 1, Math.ceil(box.height / pixel) + 1);
  };
  frame = requestAnimationFrame(tick);
  return stop;
}
