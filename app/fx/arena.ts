import { ARENA_PALETTES, type ArenaScene } from "./themes";

const FRAGMENT = `
precision mediump float;
uniform vec2 size; uniform float time; uniform float pulse; uniform float ring;
uniform float strip;
uniform vec3 deep; uniform vec3 main_; uniform vec3 accent; uniform vec3 flash;
float dither(vec2 p){ return mod(p.x + 2.0 * mod(p.y, 2.0) , 4.0) / 4.0 - .375; }
void main(){
  vec2 uv = (gl_FragCoord.xy - .5 * size) / size.y;
  float len = length(uv);
  float ang = atan(uv.y, uv.x) + (2.1 + pulse * .8) * exp(-1.5 * len) - time * .05;
  vec2 q = vec2(cos(ang), sin(ang)) * len * (9.5 - pulse * 1.3);
  for (int i = 0; i < 5; i++) {
    float k = float(i);
    q += .72 * vec2(cos(q.y * 1.15 + time * .26 + k), sin(q.x * 1.05 - time * .21 + k * 1.7));
  }
  float d = dither(gl_FragCoord.xy) * .09;
  float a = floor((.5 + .5 * sin(q.x + q.y * .7) + d) * 5.0) / 5.0;
  float b = floor((.5 + .5 * cos(q.x * .8 - q.y) + d) * 5.0) / 5.0;
  vec3 col = mix(deep, main_, smoothstep(.1, .85, a));
  col = mix(col, accent, smoothstep(.62, 1.0, b) * (.42 + pulse * .3));
  vec2 norm = (gl_FragCoord.xy - .5 * size) / (.5 * size);
  float vig = smoothstep(.35, 1.4, length(norm)) * .32;
  col = mix(col * .78, deep * .9, vig);
  float wave = exp(-pow((len - (1.0 - ring) * 1.5) * 8.0, 2.0)) * ring;
  if (gl_FragCoord.x < strip) {
    float y = gl_FragCoord.y;
    float cool = .5 + .5 * sin(y * .075 + sin(y * .03 - time * .5) * 1.7 + gl_FragCoord.x * .03 + time * .8);
    float hot = .5 + .5 * sin(y * .058 - time * .6 + 2.0);
    vec3 glow = mix(deep * .25, main_ / max(max(main_.r, main_.g), main_.b), floor((cool + d) * 6.0) / 6.0);
    glow = mix(glow, accent / max(max(accent.r, accent.g), accent.b), smoothstep(.55, 1.0, floor((hot + d) * 6.0) / 6.0));
    col = mix(col, glow, .85);
  }
  col += flash * (wave * .75 + pulse * .22 * exp(-3.0 * len));
  gl_FragColor = vec4(col, 1.0);
}`;
const VERTEX = "attribute vec2 at; void main(){ gl_Position = vec4(at, 0.0, 1.0); }";
const FRAME_MS = 1000 / 30;

type Rgb = [number, number, number];

function rgb(hex: string): Rgb {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

/** How far the backdrop reaches past the edge of a phone; `--over` in juice.css. */
const OVERHANG = 96;

/**
 * As a Home Screen app held upright, the game runs on behind the status bar, but iOS lays a heavy blur over
 * that part and lets about a fifth of the light through. The width to paint in broad, bright waves that survive it.
 */
function coveredWidth(): number {
  const root = document.documentElement;
  if (!(navigator as Navigator & { standalone?: boolean }).standalone || !root.classList.contains("is-forced-landscape")) return 0;
  const inset = Number.parseFloat(getComputedStyle(root).getPropertyValue("--phys-safe-top")) || 0;
  return inset && OVERHANG + inset;
}

/**
 * A slow pixel whirlpool rendered at a fraction of the screen size. Scenes blend
 * into each other, and hits push a shock ring through it. Without WebGL the CSS
 * gradient behind the canvas stays visible.
 */
export class ArenaRenderer {
  private readonly gl: WebGLRenderingContext | null;
  private readonly uniforms = new Map<string, WebGLUniformLocation | null>();
  private from: Rgb[] = ARENA_PALETTES.menu.map(rgb);
  private current: Rgb[] = this.from;
  private to: Rgb[] = this.from;
  private blend = 1;
  private pulse = 0;
  private ring = 0;
  private flash: Rgb = [1, 1, 1];
  private time = 40;
  private last = 0;
  private frame = 0;
  private still = false;
  /** Canvas pixels at the left that lie behind an iPhone's status bar; 0 anywhere else. */
  private strip = 0;
  private readonly observer = new ResizeObserver(() => this.resize());

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.gl = canvas.getContext("webgl", { alpha: false, antialias: false, powerPreference: "low-power" });
    if (!this.gl) {
      canvas.hidden = true;
      return;
    }
    this.setUp(this.gl);
    this.observer.observe(canvas);
    document.addEventListener("visibilitychange", this.wake);
    this.wake();
  }

  private setUp(gl: WebGLRenderingContext): void {
    const program = gl.createProgram()!;
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      this.canvas.hidden = true;
      return;
    }
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const at = gl.getAttribLocation(program, "at");
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
    for (const name of ["size", "time", "pulse", "ring", "deep", "main_", "accent", "flash", "strip"]) {
      this.uniforms.set(name, gl.getUniformLocation(program, name));
    }
  }

  private readonly resize = (): void => {
    const height = 180;
    const width = Math.round(height * (this.canvas.clientWidth / Math.max(1, this.canvas.clientHeight)));
    this.canvas.width = Math.max(100, Math.min(480, width));
    this.canvas.height = height;
    this.strip = (coveredWidth() / Math.max(1, this.canvas.clientWidth)) * this.canvas.width;
    this.gl?.viewport(0, 0, this.canvas.width, height);
    if (this.still) this.draw();
  };

  private readonly wake = (): void => {
    cancelAnimationFrame(this.frame);
    if (!this.canvas.hidden && !this.still && !document.hidden) this.frame = requestAnimationFrame(this.tick);
  };

  private readonly tick = (now: number): void => {
    this.frame = requestAnimationFrame(this.tick);
    if (now - this.last < FRAME_MS - 2) return;
    const dt = Math.max(0, Math.min(0.1, (now - this.last) / 1000));
    this.last = now;
    this.time += dt * (1 + this.pulse * 5);
    this.pulse *= Math.exp(-dt * 3.2);
    this.ring = Math.max(0, this.ring - dt * 1.7);
    this.blend = Math.min(1, this.blend + dt * 1.4);
    this.draw();
  };

  private draw(): void {
    const gl = this.gl;
    if (!gl || this.canvas.hidden) return;
    const eased = this.blend * this.blend * (3 - 2 * this.blend);
    this.current = this.from.map((c, i) => c.map((v, k) => v + (this.to[i][k] - v) * eased) as Rgb);
    const u = (name: string) => this.uniforms.get(name) ?? null;
    gl.uniform2f(u("size"), this.canvas.width, this.canvas.height);
    gl.uniform1f(u("time"), this.time);
    gl.uniform1f(u("pulse"), this.pulse);
    gl.uniform1f(u("ring"), this.ring);
    gl.uniform1f(u("strip"), this.strip);
    gl.uniform3fv(u("deep"), this.current[0]);
    gl.uniform3fv(u("main_"), this.current[1]);
    gl.uniform3fv(u("accent"), this.current[2]);
    gl.uniform3fv(u("flash"), this.flash);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  setScene(scene: ArenaScene): void {
    this.from = this.current;
    this.to = ARENA_PALETTES[scene].map(rgb);
    this.blend = this.still ? 1 : 0;
    if (this.still) this.draw();
  }

  setStill(still: boolean): void {
    this.still = still;
    if (still) this.blend = 1;
    this.wake();
    this.draw();
  }

  hit(strength: number, color: string): void {
    if (this.still) return;
    this.flash = rgb(color);
    this.pulse = Math.min(1.2, this.pulse + strength);
    if (strength > 0.3) this.ring = Math.max(this.ring, Math.min(1, 0.45 + strength * 0.6));
  }

  dispose(): void {
    cancelAnimationFrame(this.frame);
    this.observer.disconnect();
    document.removeEventListener("visibilitychange", this.wake);
  }
}
