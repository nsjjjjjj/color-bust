/**
 * Moves cards and coins between real places on the table: nothing appears or
 * leaves without coming from somewhere. Every box is measured inside the game
 * shell, which a phone held upright turns on its side.
 */

export interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface FlightOptions {
  readonly delay?: number;
  readonly duration?: number;
  /** Turn at the far end, in degrees. */
  readonly spin?: number;
  /** Height of the arc, in pixels. */
  readonly arc?: number;
  /** Size at the far end; by default the size of the place itself. */
  readonly scale?: number;
  readonly fade?: boolean;
  /** Shows this card back until the card turns over halfway. */
  readonly back?: string;
  readonly easing?: string;
  readonly onLand?: () => void;
}

const DEAL_EASE = "cubic-bezier(.18, .82, .28, 1.04)";
const LEAVE_EASE = "cubic-bezier(.5, .04, .82, .42)";

const shell = () => document.querySelector<HTMLElement>(".app-shell");

function isCalm(): boolean {
  return Boolean(document.querySelector(".app-shell.reduced-motion")) || matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Where the element stands in the shell's own space, moves in progress included. */
export function boxOf(element: Element): Box {
  const box = element.getBoundingClientRect();
  if (!document.documentElement.classList.contains("is-forced-landscape")) return { x: box.left, y: box.top, width: box.width, height: box.height };
  const { innerWidth } = window;
  return { x: box.top, y: innerWidth - box.right, width: box.height, height: box.width };
}

const centre = ({ x, y, width, height }: Box) => [x + width / 2, y + height / 2] as const;

/** A place just outside the shell, level with the box: where thrown cards go. */
export function offscreen(from: Box, side: "right" | "top" | "bottom" = "right"): Box {
  const { clientWidth = 0, clientHeight = 0 } = shell() ?? {};
  if (side === "right") return { ...from, x: clientWidth + from.width };
  return { ...from, y: side === "top" ? -from.height * 1.5 : clientHeight + from.height * 0.5 };
}

/**
 * Travels with `translate` and turns with an added `transform`, so whatever the
 * layout sets there keeps working. The turn is taken about the element's own
 * middle: a hand card is laid out by a transform, and its origin lies elsewhere.
 */
function travel(element: HTMLElement, here: Box, there: Box, { spin = 0, arc = 0, scale, fade }: FlightOptions, timing: KeyframeAnimationOptions, homeward = false): Animation {
  const [hx, hy] = centre(here);
  const [tx, ty] = centre(there);
  const [dx, dy] = [tx - hx, ty - hy];
  const size = scale ?? there.width / Math.max(1, here.width);
  const [ox, oy] = getComputedStyle(element).transformOrigin.split(" ").map(Number.parseFloat);
  const [mx, my] = [element.offsetWidth / 2 - ox, element.offsetHeight / 2 - oy];
  const turn = (angle: number, grown: number) => `translate(${mx}px, ${my}px) rotate(${angle}deg) scale(${grown}) translate(${-mx}px, ${-my}px)`;
  const stops: Keyframe[] = [
    { translate: "0px 0px", transform: turn(0, 1) },
    { translate: `${dx * 0.5}px ${dy * 0.5 - arc}px`, transform: turn(spin * 0.45, (1 + size) / 2) },
    { translate: `${dx}px ${dy}px`, transform: turn(spin, size) },
  ];
  if (homeward) stops.reverse();
  if (fade) element.animate(homeward ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 1 }, { opacity: 0 }], timing);
  return element.animate(stops, { ...timing, composite: "add" });
}

/** The printed card inside a hand slot, without its badges. */
const faceOf = (element: HTMLElement) => element.querySelector<HTMLElement>(".number-card") ?? element;

/** Squeezes the card to an edge at half way, where its back gives way to its face. */
function turnOver(element: HTMLElement, back: string, { duration, delay }: { readonly duration: number; readonly delay: number }): void {
  const cover = document.createElement("i");
  cover.className = "fx-card-back";
  cover.style.backgroundImage = back;
  element.append(cover);
  const timing = { duration, delay, fill: "both" } as const;
  cover.animate([{ opacity: 1 }, { opacity: 1, offset: 0.55 }, { opacity: 0, offset: 0.56 }, { opacity: 0 }], timing)
    .finished.then(() => cover.remove(), () => cover.remove());
  faceOf(element).animate([{ scale: "1 1" }, { scale: "1 1", offset: 0.35 }, { scale: ".08 1", offset: 0.55 }, { scale: "1 1", offset: 0.8 }, { scale: "1 1" }], timing);
}

/** Turns a card over in its place, for one that just became another. */
export function flipCard(element: HTMLElement): void {
  if (isCalm()) return;
  faceOf(element).animate([{ scale: "1 1" }, { scale: ".06 1.06" }, { scale: "1.12 1.08" }, { scale: "1 1" }], { duration: 340, easing: "ease-out" });
}

/** Brings an element that is already in its place there from somewhere else. */
export function flyIn(element: HTMLElement, from: Box, options: FlightOptions = {}): void {
  if (isCalm()) return options.onLand?.();
  if (options.back) turnOver(element, options.back, { duration: options.duration ?? 320, delay: options.delay ?? 0 });
  const flight = travel(element, boxOf(element), from, options, {
    duration: options.duration ?? 320,
    delay: options.delay ?? 0,
    easing: options.easing ?? DEAL_EASE,
    fill: "backwards",
  }, true);
  flight.onfinish = () => options.onLand?.();
}

/** Sends the element itself away. It stays gone, so it must unmount afterwards. */
export function flyOut(element: HTMLElement, to: Box, options: FlightOptions = {}): void {
  if (isCalm()) return options.onLand?.();
  travel(element, boxOf(element), to, options, {
    duration: options.duration ?? 380,
    delay: options.delay ?? 0,
    easing: options.easing ?? LEAVE_EASE,
    fill: "forwards",
  }).onfinish = () => options.onLand?.();
}

/** Where a card was last seen, for the element that takes over from it. */
const places = new Map<string, Box>();

export function leaveFrom(cardId: string, element: Element | null): void {
  if (element) places.set(cardId, boxOf(element));
}

export function takePlace(cardId: string): Box | undefined {
  const box = places.get(cardId);
  places.delete(cardId);
  return box;
}

const layers = new Map<boolean, HTMLElement>();

/** Copies live here, above the table, after React has let go of the original. */
/** Cards fly under the explosions; what a step gave is read above them (`top`). */
function flightLayer(top = false): HTMLElement | null {
  const host = shell();
  if (!host) return null;
  let layer = layers.get(top);
  if (layer?.parentElement !== host) {
    layer = document.createElement("div");
    layer.className = `fx-flights${top ? " is-top" : ""}`;
    layer.setAttribute("aria-hidden", "true");
    host.append(layer);
    layers.set(top, layer);
  }
  return layer;
}

function place(node: HTMLElement, { x, y, width, height }: Box): HTMLElement | null {
  const host = flightLayer();
  if (!host) return null;
  Object.assign(node.style, { position: "absolute", left: `${x}px`, top: `${y}px`, width: `${width}px`, height: `${height}px`, margin: "0" });
  host.append(node);
  return node;
}

/** Sends a copy of the element away; the original may unmount at once. */
export function flyCopy(source: HTMLElement, to: Box, options: FlightOptions = {}): void {
  if (isCalm()) return options.onLand?.();
  const from = boxOf(source);
  const copy = source.cloneNode(true) as HTMLElement;
  copy.removeAttribute("id");
  copy.style.pointerEvents = "none";
  copy.style.transform = "none";
  copy.style.animation = "none";
  send(copy, from, to, options);
}

/** Sends the picture of a core or catalyst across the table, without its slot. */
export function flyPicture(art: string, from: Box, to: Box, options: FlightOptions = {}): void {
  if (isCalm()) return options.onLand?.();
  const picture = new Image();
  picture.src = art;
  picture.alt = "";
  picture.className = "fx-picture";
  send(picture, from, to, options);
}

function send(copy: HTMLElement, from: Box, to: Box, options: FlightOptions): void {
  if (!place(copy, from)) return;
  const flight = travel(copy, from, to, options, {
    duration: options.duration ?? 380,
    delay: options.delay ?? 0,
    easing: options.easing ?? LEAVE_EASE,
    fill: "both",
  });
  flight.onfinish = () => {
    options.onLand?.();
    // Whatever takes over needs a frame or two to draw itself.
    window.setTimeout(() => copy.remove(), options.onLand ? 60 : 0);
  };
  flight.oncancel = () => copy.remove();
}

/** A small glowing token, such as a coin or a scrap of heat, from one place to another. */
export function flyToken(text: string, from: Element, to: Element, options: FlightOptions = {}): void {
  if (isCalm()) return options.onLand?.();
  const token = document.createElement("b");
  token.className = "fx-token";
  token.textContent = text;
  const [x, y] = centre(boxOf(from));
  const [tx, ty] = centre(boxOf(to));
  if (!place(token, { x, y, width: 0, height: 0 })) return;
  Object.assign(token.style, { width: "max-content", height: "1.7em" });
  const box = { x: x - token.offsetWidth / 2, y: y - token.offsetHeight / 2, width: token.offsetWidth, height: token.offsetHeight };
  Object.assign(token.style, { left: `${box.x}px`, top: `${box.y}px` });
  const flight = travel(token, box, { ...box, x: tx - box.width / 2, y: ty - box.height / 2 }, { arc: 26, scale: 0.8, ...options }, {
    duration: options.duration ?? 260,
    delay: options.delay ?? 0,
    easing: options.easing ?? "cubic-bezier(.4, .1, .7, 1)",
    fill: "both",
  });
  flight.onfinish = () => {
    token.remove();
    options.onLand?.();
  };
}

/** A blow without a journey: the element swells, twists, and settles where it stands. */
export function punch(element: Element | null | undefined, strength = 1, duration = 320): void {
  if (!element || isCalm()) return;
  const turn = (Math.random() < 0.5 ? -1 : 1) * 3 * strength;
  element.animate([
    { scale: "1", rotate: "0deg" },
    { scale: String(1 + 0.16 * strength), rotate: `${turn}deg`, offset: 0.16, easing: "ease-out" },
    { scale: String(1 - 0.04 * strength), rotate: `${-turn * 0.5}deg`, offset: 0.46, easing: "ease-in-out" },
    { scale: String(1 + 0.02 * strength), rotate: `${turn * 0.2}deg`, offset: 0.72, easing: "ease-in-out" },
    { scale: "1", rotate: "0deg" },
  ], duration);
}

const JOLT_FROM = 0.5;

/** A panel takes a heavy blow (0.5 to 1.5): it rattles and flares. Lighter ones leave it standing. */
export function jolt(element: Element | null | undefined, strength: number, color = "#ffb03a"): void {
  if (!element || isCalm() || strength < JOLT_FROM) return;
  const swings = 3 + Math.round(strength * 3);
  const reach = 2 + strength * 6;
  const frames: Keyframe[] = Array.from({ length: swings }, (_, index) => {
    const left = (1 - index / swings) ** 1.4;
    const side = index % 2 ? -1 : 1;
    return {
      translate: `${side * reach * left}px ${(Math.random() - 0.5) * reach * left}px`,
      rotate: `${-side * strength * 0.8 * left}deg`,
      filter: `brightness(${1 + 0.35 * strength * left})`,
      boxShadow: `0 0 ${8 + 18 * strength * left}px ${3 * strength * left}px ${color}`,
    };
  });
  element.animate([...frames, { translate: "0 0", rotate: "0deg", filter: "brightness(1)", boxShadow: `0 0 0 0 ${color}00` }], { duration: 240 + strength * 260, easing: "linear" });
}

const DIGIT_STEP_MS = 85;
const DIGIT_FALL_MS = 150;
const READ_MS = 620;

/** How long the last digit keeps a great hand waiting, and how much longer its number stays, by tier. */
const SUSPENSE_MS = [0, 0, 70, 260, 380, 520];
const AWE_MS = [0, 0, 60, 320, 620, 1050];

/** How long a hand's total takes to land and be read, at normal speed. */
export const tallyTime = (total: number, tier: number) => String(total).length * DIGIT_STEP_MS + DIGIT_FALL_MS + READ_MS + SUSPENSE_MS[tier] + AWE_MS[tier];

export interface TallyOptions {
  /** 0 for a small hand, 3 for one that covers the whole goal by itself, up to 5 for many times the goal. */
  readonly tier: number;
  readonly pace: number;
  /** Where the digits end up. */
  readonly to: Element | null;
  /** Each digit hitting the table; `last` closes the number. */
  readonly onDigit: (index: number, last: boolean) => void;
  readonly onArrive: (index: number, last: boolean) => void;
}

/** A hand's total falls onto the table digit by digit, then flies into the round's output. Bigger totals fall harder. Returns what takes it off early. */
export function tally(total: number, on: Element, { tier, pace, to, onDigit, onArrive }: TallyOptions): () => void {
  const host = flightLayer(true);
  if (!host) return () => undefined;
  const number = document.createElement("div");
  number.className = `fx-tally is-tier-${tier}`;
  const glyphs = [...total.toLocaleString()].map((text) => {
    const glyph = document.createElement("b");
    glyph.textContent = text;
    number.append(glyph);
    return glyph;
  });
  const digits = glyphs.filter((glyph) => /\d/.test(glyph.textContent ?? ""));
  host.append(number);
  const room = (host.clientWidth * 0.72) / number.offsetWidth;
  if (room < 1) number.style.fontSize = `calc(var(--size) * ${room})`;
  const box = boxOf(on);
  const x = box.x + (box.width - number.offsetWidth) / 2;
  Object.assign(number.style, {
    left: `${Math.max(4, Math.min(host.clientWidth - number.offsetWidth - 4, x))}px`,
    top: `${Math.max(4, box.y + (box.height - number.offsetHeight) / 2)}px`,
  });
  const hold = tallyTime(total, tier) * pace;
  const timers: number[] = [];
  const later = (run: () => void, delay: number) => timers.push(window.setTimeout(run, delay));
  let gone = false;
  const cancel = () => {
    gone = true;
    timers.forEach((timer) => window.clearTimeout(timer));
    number.remove();
  };
  if (isCalm()) {
    onDigit(digits.length - 1, true);
    later(() => number.remove(), hold);
    return cancel;
  }

  let landed = -1;
  glyphs.forEach((glyph) => {
    const isDigit = digits.includes(glyph);
    if (isDigit) landed += 1;
    const index = Math.max(0, landed);
    const last = isDigit && index === digits.length - 1;
    const wait = (index * DIGIT_STEP_MS + (last ? SUSPENSE_MS[tier] : 0)) * pace;
    const grown = last ? 4 + tier : 2.6 + tier * 0.4;
    glyph.animate([
      { opacity: 0, scale: String(grown), translate: `0 ${-40 - tier * 16}px`, rotate: `${(Math.random() - 0.5) * 30}deg` },
      { opacity: 1, scale: String((1 + grown) / 2), offset: 0.4, easing: "ease-in" },
      { opacity: 1, scale: "1.28 .7", translate: "0 6px", rotate: "0deg", offset: 0.62 },
      { scale: ".94 1.1", translate: "0 -4px", offset: 0.8 },
      { scale: "1", translate: "0 0" },
    ], { duration: DIGIT_FALL_MS * 1.6, delay: wait, fill: "backwards", easing: "ease-in" });
    if (!isDigit) return;
    later(() => {
      onDigit(index, last);
      if (!last) return;
      number.classList.add("is-down");
      // Great hands bring shock waves of their own.
      for (let wave = 0; wave <= tier && tier < 3; wave += 1) {
        const ring = document.createElement("i");
        ring.style.animationDelay = `${wave * 90}ms`;
        number.prepend(ring);
      }
      number.animate([{ scale: "1" }, { scale: String(1.12 + tier * 0.1), offset: 0.2 }, { scale: "1" }], { duration: 300 + tier * 60, easing: "ease-out" });
    }, wait + DIGIT_FALL_MS);
  });

  later(() => {
    number.classList.add("is-leaving");
    const [tx, ty] = to ? centre(boxOf(to)) : [0, 0];
    glyphs.forEach((glyph, order) => {
      const index = digits.indexOf(glyph);
      const [gx, gy] = centre(boxOf(glyph));
      const flight = glyph.animate([
        { translate: "0 0", scale: "1", opacity: 1 },
        { translate: `${(tx - gx) * 0.3}px ${(ty - gy) * 0.3 - 46}px`, scale: ".85", opacity: 1, offset: 0.4 },
        { translate: `${tx - gx}px ${ty - gy}px`, scale: ".3", opacity: index < 0 ? 0 : 0.9 },
      ], { duration: 330 * pace, delay: order * 38 * pace, easing: "cubic-bezier(.5, 0, .85, .5)", fill: "forwards" });
      flight.onfinish = () => {
        if (gone) return;
        glyph.style.visibility = "hidden";
        if (index >= 0) onArrive(index, index === digits.length - 1);
        if (order === glyphs.length - 1) number.remove();
      };
    });
  }, hold);
  return cancel;
}

export type ScoreTone = "chips" | "mult" | "xmult" | "coins";

/** What a step gave, stamped on the thing that gave it. It never travels: it hits, stays to be read, and is gone. */
export function stamp(on: Element, values: readonly (readonly [text: string, tone: ScoreTone])[], { duration = 640, big = false, size = 1 }: { readonly duration?: number; readonly big?: boolean; readonly size?: number } = {}): void {
  const host = flightLayer(true);
  if (!host || values.length === 0) return;
  const box = boxOf(on);
  const label = document.createElement("div");
  label.className = `fx-stamp${big ? " is-big" : ""}`;
  for (const [text, tone] of values) {
    const value = document.createElement("b");
    value.className = `is-${tone}`;
    value.textContent = text;
    label.append(value);
  }
  label.style.setProperty("--stamp-size", String(size));
  host.append(label);
  // Cards in the top row have no room above them.
  const below = box.y < label.offsetHeight * 1.5;
  const x = box.x + box.width / 2 - label.offsetWidth / 2;
  const y = big ? box.y + (box.height - label.offsetHeight) / 2 : below ? box.y + box.height - label.offsetHeight * 0.7 : box.y - label.offsetHeight * 0.55;
  Object.assign(label.style, { left: `${Math.max(4, Math.min(host.clientWidth - label.offsetWidth - 4, x))}px`, top: `${y}px` });
  const tilt = Math.random() < 0.5 ? -1 : 1;
  const frames: Keyframe[] = isCalm() ? [{ opacity: 1 }, { opacity: 1 }] : [
    { scale: "0", rotate: `${tilt * -16}deg`, easing: "cubic-bezier(.2, .8, .3, 1)" },
    { scale: "1.45", rotate: `${tilt * 7}deg`, offset: 0.13, easing: "ease-in-out" },
    { scale: ".92", rotate: `${tilt * -3}deg`, offset: 0.26, easing: "ease-in-out" },
    { scale: "1", rotate: `${tilt * 2}deg`, offset: 0.36 },
    { scale: "1", rotate: `${tilt * 2}deg`, offset: 0.84, easing: "ease-in" },
    { scale: "0", rotate: `${tilt * -8}deg` },
  ];
  const done = () => label.remove();
  label.animate(frames, { duration, fill: "forwards" }).finished.then(done, done);
}

/** From the burning edge, already almost gone, back into the card. */
const rgb = (hex: string) => [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));

/** Eats a card picture away from its lower edge, pixel by pixel, wherever it stands. `colors` run from the brightest to the darkest. */
export function burnAway(source: HTMLElement | Box, art: string, colors: readonly string[], { duration = 620, onLand }: FlightOptions = {}): void {
  if (isCalm()) return onLand?.();
  const canvas = document.createElement("canvas");
  canvas.className = "fx-burn";
  canvas.style.setProperty("--burn", colors[1]);
  const edge = colors.map(rgb);
  if (!place(canvas, source instanceof Element ? boxOf(source) : source)) return;
  const image = new Image();
  image.onerror = () => canvas.remove();
  image.onload = () => {
    canvas.width = 96;
    canvas.height = 144;
    const pen = canvas.getContext("2d", { willReadFrequently: true });
    if (!pen) return canvas.remove();
    pen.imageSmoothingEnabled = false;
    pen.drawImage(image, 0, 0, canvas.width, canvas.height);
    const whole = pen.getImageData(0, 0, canvas.width, canvas.height);
    // Blocks of two pixels catch fire together, lower ones first.
    const noise = Float32Array.from({ length: (canvas.width / 2) * (canvas.height / 2) }, (_, index) => {
      const row = Math.floor(index / (canvas.width / 2)) / (canvas.height / 2);
      return (1 - row) * 0.62 + Math.random() * 0.38;
    });
    const started = performance.now();
    const draw = (now: number) => {
      const progress = Math.min(1, (now - started) / duration);
      const heat = progress * 1.18;
      const frame = new ImageData(new Uint8ClampedArray(whole.data), canvas.width, canvas.height);
      for (let y = 0; y < canvas.height; y += 1) {
        for (let x = 0; x < canvas.width; x += 1) {
          const left = noise[(y >> 1) * (canvas.width / 2) + (x >> 1)] - heat;
          if (left > 0.16) continue;
          const at = (y * canvas.width + x) * 4;
          if (left <= 0) frame.data[at + 3] = 0;
          else if (frame.data[at + 3]) frame.data.set(edge[Math.floor((left / 0.16) * (edge.length - 0.01))], at);
        }
      }
      pen.putImageData(frame, 0, 0);
      if (progress < 1) requestAnimationFrame(draw);
      else {
        canvas.remove();
        onLand?.();
      }
    };
    requestAnimationFrame(draw);
  };
  image.src = art;
}
