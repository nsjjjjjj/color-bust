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

/** `translate`, `rotate`, and `scale` stay clear of the `transform` a layout sets. */
function pathBetween(here: Box, there: Box, { spin = 0, arc = 0, scale, fade }: FlightOptions): Keyframe[] {
  const [hx, hy] = centre(here);
  const [tx, ty] = centre(there);
  const [dx, dy] = [tx - hx, ty - hy];
  const size = scale ?? there.width / Math.max(1, here.width);
  return [
    { translate: "0 0", rotate: "0deg", scale: 1, opacity: 1 },
    { translate: `${dx * 0.5}px ${dy * 0.5 - arc}px`, rotate: `${spin * 0.45}deg`, scale: (1 + size) / 2, opacity: 1, offset: 0.5 },
    { translate: `${dx}px ${dy}px`, rotate: `${spin}deg`, scale: size, opacity: fade ? 0 : 1 },
  ];
}

/** Brings an element that is already in its place there from somewhere else. */
export function flyIn(element: HTMLElement, from: Box, options: FlightOptions = {}): void {
  if (isCalm()) return options.onLand?.();
  const flight = element.animate(pathBetween(boxOf(element), from, options).reverse().map((frame, index) => ({ ...frame, offset: [0, 0.5, 1][index] })), {
    duration: options.duration ?? 320,
    delay: options.delay ?? 0,
    easing: options.easing ?? DEAL_EASE,
    fill: "backwards",
  });
  flight.onfinish = () => options.onLand?.();
}

let layer: HTMLElement | null = null;

/** Copies live here, above the table, after React has let go of the original. */
function flightLayer(): HTMLElement | null {
  const host = shell();
  if (!host) return null;
  if (layer?.parentElement !== host) {
    layer = document.createElement("div");
    layer.className = "fx-flights";
    layer.setAttribute("aria-hidden", "true");
    host.append(layer);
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
  if (!place(copy, from)) return;
  const flight = copy.animate(pathBetween(from, to, options), {
    duration: options.duration ?? 380,
    delay: options.delay ?? 0,
    easing: options.easing ?? LEAVE_EASE,
    fill: "both",
  });
  flight.onfinish = () => {
    copy.remove();
    options.onLand?.();
  };
  flight.oncancel = () => copy.remove();
}

/** A small glowing token, such as a coin or a scrap of heat, from one place to another. */
export function flyToken(text: string, tone: "chips" | "mult" | "xmult" | "coins", from: Element, to: Element, options: FlightOptions = {}): void {
  if (isCalm()) return options.onLand?.();
  const token = document.createElement("b");
  token.className = `fx-token is-${tone}`;
  token.textContent = text;
  const start = boxOf(from);
  const [x, y] = centre(start);
  const box = { x: x - 24, y: y - 14, width: 48, height: 28 };
  if (!place(token, box)) return;
  const [tx, ty] = centre(boxOf(to));
  const flight = token.animate(pathBetween(box, { ...box, x: tx - 24, y: ty - 14 }, { arc: 26, scale: 0.8, ...options }), {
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

/** From the burning edge, already almost gone, back into the card. */
const EMBER = [[255, 244, 180], [255, 176, 46], [240, 82, 24], [96, 22, 12]] as const;

/** Burns a card picture up from its lower edge, pixel by pixel, wherever it stands. */
export function burnAway(source: HTMLElement, art: string, { duration = 620, onLand }: FlightOptions = {}): void {
  if (isCalm()) return onLand?.();
  const canvas = document.createElement("canvas");
  canvas.className = "fx-burn";
  if (!place(canvas, boxOf(source))) return;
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
          else if (frame.data[at + 3]) frame.data.set(EMBER[Math.floor((left / 0.16) * 3.99)], at);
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
