/**
 * The end of a hand that covers the whole goal by itself. The screen sinks into
 * the dark while everything is drawn to the sum on the panel; then it all comes
 * back out at once. Painted in large pixels around the panel.
 */
const STEP_MS = 1000 / 30;
const TAU = Math.PI * 2;
const rand = (lo: number, hi: number) => lo + Math.random() * (hi - lo);

export interface Finale {
  /** The sum breaks out: light, shock waves, and rays. */
  readonly blow: () => void;
  readonly stop: () => void;
}

/** `at` and the boxes in `kept`, which stay in plain sight, are in CSS pixels of the host; `level` runs from 3 to 5. */
export function playFinale(host: HTMLElement, at: readonly [number, number], kept: readonly { x: number; y: number; width: number; height: number }[], colors: readonly string[], level: number): Finale {
  const pixel = Math.max(3, Math.round(host.clientWidth / 300));
  const canvas = document.createElement("canvas");
  canvas.className = "fx-field";
  canvas.width = Math.ceil(host.clientWidth / pixel);
  canvas.height = Math.ceil(host.clientHeight / pixel);
  const ctx = canvas.getContext("2d");
  if (!ctx) return { blow: () => undefined, stop: () => undefined };
  host.append(canvas);

  const { width: w, height: h } = canvas;
  const [x, y] = [at[0] / pixel, at[1] / pixel];
  const far = Math.hypot(w, h);
  const [hot, bright, body = bright] = colors;
  const rayCount = 9 + level * 2;
  const rays = Array.from({ length: rayCount }, (_, index) => ({ turn: (index / rayCount) * TAU + rand(-0.08, 0.08), half: rand(0.045, 0.11) }));
  const streaks = Array.from({ length: 18 + level * 4 }, () => ({ turn: rand(0, TAU), at: rand(0, 1), length: rand(8, 22) }));
  const cracks = Array.from({ length: level >= 5 ? 9 : level >= 4 ? 5 : 0 }, (_, index) => {
    let turn = (index / (level >= 5 ? 9 : 5)) * TAU + rand(-0.3, 0.3);
    const points: [number, number][] = [[x, y]];
    for (let reach = 0; reach < far * 0.6;) {
      const step = rand(9, 20);
      const [px, py] = points[points.length - 1];
      points.push([px + Math.cos(turn) * step, py + Math.sin(turn) * step]);
      turn += rand(-0.45, 0.45);
      reach += step;
    }
    return points;
  });
  const life = 700 + level * 240;
  const started = performance.now();
  let blownAt = 0;
  let drawn = 0;
  let frame = 0;

  const stop = () => {
    cancelAnimationFrame(frame);
    canvas.remove();
  };

  /** Everything runs towards the number. */
  const inhale = (age: number) => {
    const depth = Math.min(1, age / 180);
    ctx.globalAlpha = 0.74 * depth;
    ctx.fillStyle = "#1a1338";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = bright;
    for (const { turn, at: phase, length } of streaks) {
      const run = 1 - ((phase + age / 420) % 1);
      const from = run * run * far * 0.55 + 14;
      ctx.globalAlpha = depth * (1 - run) * 0.9;
      for (let i = 0; i < length * run + 2; i += 1) ctx.fillRect(Math.round(x + Math.cos(turn) * (from + i)), Math.round(y + Math.sin(turn) * (from + i)), 2, 2);
    }
  };

  const burst = (age: number) => {
    const t = age / life;
    const left = 1 - t;
    // The dark stays under the light for a while, so the number is the brightest thing on the screen.
    ctx.globalAlpha = 0.6 * left ** 1.5;
    ctx.fillStyle = "#1a1338";
    ctx.fillRect(0, 0, w, h);

    const reach = far * Math.min(1, age / 130);
    const spin = age * 0.00028 * (level - 1);
    rays.forEach(({ turn, half }, index) => {
      ctx.globalAlpha = 0.62 * left ** 1.2;
      ctx.fillStyle = index % 3 === 0 ? hot : index % 3 === 1 ? bright : body;
      const wide = half * (1 + 0.35 * Math.sin(age * 0.012 + index * 2));
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(turn + spin - wide) * reach, y + Math.sin(turn + spin - wide) * reach);
      ctx.lineTo(x + Math.cos(turn + spin + wide) * reach, y + Math.sin(turn + spin + wide) * reach);
      ctx.fill();
    });

    for (const points of cracks) {
      const shown = Math.min(1, age / 160) * (points.length - 1);
      for (const [color, width] of [[body, 3], [hot, 1]] as const) {
        ctx.globalAlpha = Math.min(1, left * 1.6);
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.beginPath();
        points.slice(0, Math.ceil(shown) + 1).forEach(([px, py], index) => (index ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
        ctx.stroke();
      }
    }

    for (let wave = 0; wave < level - 1; wave += 1) {
      const run = (age - wave * 130) / 620;
      if (run < 0 || run > 1) continue;
      const radius = far * 0.75 * (1 - (1 - run) ** 2.4);
      ctx.globalAlpha = (1 - run) ** 1.3;
      ctx.strokeStyle = wave % 2 ? bright : hot;
      ctx.lineWidth = Math.max(1, (1 - run) * (5 + level));
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, TAU);
      ctx.stroke();
    }

    // One short flash, never a flicker.
    if (age < 150) {
      ctx.globalAlpha = 0.8 * (1 - age / 150);
      ctx.fillStyle = "#fff4d6";
      ctx.fillRect(0, 0, w, h);
    }
  };

  const tick = (now: number) => {
    if (!canvas.isConnected || (blownAt ? now - blownAt >= life : now - started > 4000)) return stop();
    frame = requestAnimationFrame(tick);
    if (now - drawn < STEP_MS - 2) return;
    drawn = now;
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, w, h);
    if (blownAt) burst(Math.max(0, now - blownAt));
    else inhale(Math.max(0, now - started));
    for (const box of kept) ctx.clearRect(Math.floor(box.x / pixel), Math.floor(box.y / pixel), Math.ceil(box.width / pixel) + 1, Math.ceil(box.height / pixel) + 1);
  };
  frame = requestAnimationFrame(tick);
  return { blow: () => { blownAt = performance.now(); }, stop };
}
