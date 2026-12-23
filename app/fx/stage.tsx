"use client";

import { useEffect, useRef } from "react";
import { ArenaRenderer } from "./arena";
import { ParticleField } from "./particles";
import { FX_THEMES, type ArenaScene, type FxThemeId } from "./themes";

export interface FxHit {
  /** Screen shake, 0 to 1. Repeated hits add up. */
  readonly shake: number;
  /** Backdrop surge, 0 to 1. Defaults to the shake amount. */
  readonly surge?: number;
  readonly theme?: FxThemeId;
  readonly color?: string;
  /** Particles start from the centre of this element. */
  readonly from?: Element | null;
  readonly power?: number;
  /** Large artwork that flashes behind the cards. */
  readonly art?: string;
}

const MAX_OFFSET_PX = 15;
const MAX_TILT_DEG = 1.1;

/** Accumulating, decaying shake. The square keeps small hits subtle and stacks big ones. */
class ScreenShake {
  private trauma = 0;
  private punch = 0;
  private frame = 0;
  private last = 0;
  private target: HTMLElement | null = null;

  add(amount: number): void {
    this.trauma = Math.min(1, this.trauma + amount);
    this.punch = Math.min(1, this.punch + amount * 0.8);
    if (this.frame) return;
    this.target = document.querySelector<HTMLElement>(".app-shell > main");
    this.last = performance.now();
    this.frame = requestAnimationFrame(this.tick);
  }

  private readonly tick = (now: number): void => {
    const target = this.target;
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.trauma = Math.max(0, this.trauma - dt * 1.5);
    this.punch *= Math.exp(-dt * 11);
    if (!target?.isConnected || (this.trauma === 0 && this.punch < 0.01)) {
      this.stop();
      return;
    }
    const strength = this.trauma ** 2 * Math.min(1, Math.max(0.5, target.clientHeight / 800));
    const t = now / 1000;
    const x = Math.sin(t * 71) * 0.6 + Math.sin(t * 113 + 1.3) * 0.4;
    const y = Math.sin(t * 83 + 2.1) * 0.6 + Math.sin(t * 127 + 0.4) * 0.4;
    target.style.translate = `${(x * strength * MAX_OFFSET_PX).toFixed(2)}px ${(y * strength * MAX_OFFSET_PX).toFixed(2)}px`;
    target.style.rotate = `${(Math.sin(t * 59 + 0.7) * strength * MAX_TILT_DEG).toFixed(3)}deg`;
    target.style.scale = (1 + this.punch * 0.014).toFixed(4);
    this.frame = requestAnimationFrame(this.tick);
  };

  stop(): void {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.trauma = 0;
    this.punch = 0;
    for (const property of ["translate", "rotate", "scale"]) this.target?.style.removeProperty(property);
    this.target = null;
  }
}

class FxDirector {
  private arena: ArenaRenderer | null = null;
  private field: ParticleField | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private cutIn: HTMLElement | null = null;
  private readonly screen = new ScreenShake();
  private calm = false;
  private scene: ArenaScene = "menu";

  attach(arena: HTMLCanvasElement, particles: HTMLCanvasElement, cutIn: HTMLElement): () => void {
    this.arena = new ArenaRenderer(arena);
    this.field = new ParticleField(particles);
    this.canvas = particles;
    this.cutIn = cutIn;
    this.arena.setScene(this.scene);
    this.arena.setStill(this.calm);
    return () => {
      this.arena?.dispose();
      this.field?.dispose();
      this.screen.stop();
      this.arena = null;
      this.field = null;
    };
  }

  setScene(scene: ArenaScene): void {
    if (scene === this.scene) return;
    this.scene = scene;
    this.arena?.setScene(scene);
  }

  setCalm(calm: boolean): void {
    this.calm = calm;
    this.arena?.setStill(calm);
    if (calm) this.screen.stop();
  }

  hit({ shake, surge = shake, theme, color, from, power = 1, art }: FxHit): void {
    if (this.calm) return;
    const style = theme ? FX_THEMES[theme] : null;
    this.arena?.hit(surge, color ?? style?.colors[1] ?? "#ffffff");
    if (shake > 0) this.screen.add(shake);
    if (style && from) {
      const [x, y] = this.locate(from);
      this.field?.burst(style.motion, style.colors, x, y, power);
    }
    if (art && style) this.flashArt(art, style.motion, style.colors[1]);
    if (shake >= 0.4) navigator.vibrate?.(Math.round(shake * 40));
  }

  confetti(): void {
    if (!this.calm) this.field?.confetti(FX_THEMES.prism.colors);
  }

  /** Element centre in canvas pixels, undoing the 90° turn of a portrait phone. */
  private locate(element: Element): readonly [number, number] {
    const canvas = this.canvas!.getBoundingClientRect();
    const box = element.getBoundingClientRect();
    const x = box.left + box.width / 2 - canvas.left;
    const y = box.top + box.height / 2 - canvas.top;
    return document.documentElement.classList.contains("is-forced-landscape")
      ? [y, canvas.width - x]
      : [x, y];
  }

  private flashArt(src: string, motion: string, color: string): void {
    const holder = this.cutIn;
    if (!holder) return;
    const image = document.createElement("img");
    image.src = src;
    image.alt = "";
    image.className = `fx-cutin-art is-${motion}`;
    image.style.setProperty("--fx-color", color);
    image.addEventListener("animationend", () => image.remove());
    holder.replaceChildren(image);
  }
}

export const fx = new FxDirector();

/** Backdrop behind the whole app and particle layer above it. Mount once. */
export function FxStage({ scene, calm }: { readonly scene: ArenaScene; readonly calm: boolean }) {
  const arenaRef = useRef<HTMLCanvasElement>(null);
  const particleRef = useRef<HTMLCanvasElement>(null);
  const cutInRef = useRef<HTMLDivElement>(null);

  useEffect(() => fx.attach(arenaRef.current!, particleRef.current!, cutInRef.current!), []);
  useEffect(() => fx.setScene(scene), [scene]);
  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => fx.setCalm(calm || query.matches);
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, [calm]);

  return (
    <>
      <div className="fx-backdrop" aria-hidden="true">
        <canvas ref={arenaRef} className="fx-arena" />
        <div ref={cutInRef} className="fx-cutin" />
      </div>
      <canvas ref={particleRef} className="fx-particles" aria-hidden="true" />
    </>
  );
}
