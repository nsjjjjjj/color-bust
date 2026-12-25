"use client";

import { useEffect, useRef } from "react";
import type { ReactionId } from "../../lib/game/reactions";
import { ArenaRenderer } from "./arena";
import { BLAST_LOOKS, CHARGE_S } from "./blast";
import { castField } from "./field";
import { ParticleField } from "./particles";
import { FX_THEMES, sceneEdgeColor, type ArenaScene, type FxThemeId } from "./themes";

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
}

/** The card width, in CSS pixels, that explosions are drawn for. */
const BLAST_CARD_WIDTH = 116;

export interface FxDetonation {
  readonly reaction: ReactionId;
  readonly name: string;
  readonly card: Element | null;
  /** Null when the card met an element left on the table. */
  readonly partner: Element | null;
  readonly others: readonly Element[];
  /** Elements of the card and of what it met. */
  readonly themes: readonly [FxThemeId, FxThemeId];
  /** 1 for a first reaction, more along a chain. */
  readonly power: number;
}

/** Time from the first move to the impact of two colliding cards. */
export const COLLIDE_MS = 210;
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
    // A frame can carry a time from before the hit that woke it; running backwards would blow the punch up.
    const dt = Math.max(0, Math.min(0.05, (now - this.last) / 1000));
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
  private hosts: readonly [HTMLElement, HTMLElement] | null = null;
  private readonly screen = new ScreenShake();
  private calm = false;
  private hitStopTimer = 0;
  /** How hot the hand on the table runs, 0 to 5; every blow is as much larger. */
  private rage = 0;
  private readonly blastTimers = new Set<number>();
  private scene: ArenaScene = "menu";

  attach(arena: HTMLCanvasElement, particles: HTMLCanvasElement, hosts: readonly [HTMLElement, HTMLElement]): () => void {
    this.arena = new ArenaRenderer(arena);
    this.field = new ParticleField(particles);
    this.canvas = particles;
    this.hosts = hosts;
    this.arena.setScene(this.scene);
    this.arena.setStill(this.calm);
    return () => {
      this.arena?.dispose();
      this.field?.dispose();
      this.screen.stop();
      this.setChain(0);
      this.setRage(0);
      window.clearTimeout(this.hitStopTimer);
      this.blastTimers.forEach((timer) => window.clearTimeout(timer));
      this.blastTimers.clear();
      delete document.documentElement.dataset.hitstop;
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
    if (calm) {
      this.screen.stop();
      this.setRage(0);
    }
  }

  hit({ shake, surge = shake, theme, color, from, power = 1 }: FxHit): void {
    if (this.calm) return;
    const style = theme ? FX_THEMES[theme] : null;
    this.arena?.hit(surge, color ?? style?.colors[1] ?? "#ffffff");
    if (shake > 0) this.screen.add(shake * (1 + this.rage * 0.12));
    if (style && from) {
      const [x, y] = this.locate(from);
      this.field?.burst(style.motion, style.colors, x, y, power * (1 + this.rage * 0.2), this.wallet());
    }
    if (shake >= 0.4) navigator.vibrate?.(Math.round(shake * 40));
  }

  /** A panel spits sparks from its edges. */
  flare(panel: Element | null, theme: FxThemeId, power: number): void {
    if (this.calm || !panel) return;
    const [x, y] = this.locate(panel);
    const { offsetWidth: w, offsetHeight: h } = panel as HTMLElement;
    this.field?.flare([x - w / 2, y - h / 2, w, h], FX_THEMES[theme].colors, power * (1 + this.rage * 0.15));
  }

  /**
   * How hot the hand runs: every level throws more kinds of things about, more
   * often and faster. Returns whether it just got hotter. 0 ends it.
   */
  setRage(level: number, themes: readonly FxThemeId[] = [], cards: ArrayLike<Element> = [], board?: Element | null): boolean {
    const root = document.documentElement;
    const next = this.calm || !cards.length || !board || !themes.length ? 0 : level;
    const hotter = next > this.rage;
    this.rage = next;
    if (!next) {
      delete root.dataset.rage;
      this.field?.setStorm(null);
      return false;
    }
    root.dataset.rage = String(next);
    const [first, last] = [cards[0] as HTMLElement, cards[cards.length - 1] as HTMLElement];
    const [ax, ay] = this.locate(first);
    const [bx, by] = this.locate(last);
    this.field?.setStorm({
      level: next,
      palettes: themes.map((theme) => FX_THEMES[theme].colors),
      centre: [(ax + bx) / 2, (ay + by) / 2],
      reach: [Math.abs(bx - ax) / 2 + first.offsetWidth * 0.75, first.offsetHeight * 0.62],
      goal: this.locate(board!),
    });
    if (hotter) this.arena?.hit(0.3 + next * 0.14, FX_THEMES[themes[0]].colors[1]);
    return hotter;
  }

  /** Stamps a short line across the table, above the cards. */
  slam(title: string, value: string): void {
    if (this.calm || !this.canvas) return;
    const stamp = document.createElement("div");
    stamp.className = "fx-slam";
    stamp.setAttribute("aria-hidden", "true");
    const [small, big] = [document.createElement("span"), document.createElement("b")];
    small.textContent = title;
    big.textContent = value;
    stamp.append(small, big);
    stamp.addEventListener("animationend", (event) => event.target === stamp && stamp.remove());
    this.canvas.after(stamp);
  }

  /** Tells the stylesheet how far the current chain has climbed; 0 ends it. */
  setChain(length: number): void {
    const root = document.documentElement;
    if (length > 0) root.dataset.chain = String(Math.min(9, length));
    else delete root.dataset.chain;
  }

  /**
   * Two elements rush together and explode between their cards. `boom` runs at
   * the moment of detonation, for the sound.
   */
  detonate({ reaction, name, card, partner, others, themes, power }: FxDetonation, boom: () => void): void {
    if (this.calm || !card) {
      boom();
      return;
    }
    const flash = BLAST_LOOKS[reaction].flash;
    const [cx, cy] = this.locate(card);
    const [px, py] = partner ? this.locate(partner) : [cx, cy];
    const at = [(cx + px) / 2, (cy + py) / 2] as const;
    // A leftover element has no card, so it comes up from the slot under this one.
    const ends = partner ? [[cx, cy], [px, py]] as const : [[cx, cy - 90], [cx, cy + 90]] as const;
    const size = Math.max(0.45, Math.min(1.45, (card as HTMLElement).offsetWidth / BLAST_CARD_WIDTH));
    this.field?.detonate({
      reaction, at, power, size,
      sources: ends.map((from, index) => [from, FX_THEMES[themes[index]].colors] as const),
      others: others.map((other) => this.locate(other)),
    });
    this.blastTimers.add(window.setTimeout(() => {
      boom();
      this.arena?.hit(Math.min(1, 0.7 + power * 0.1), flash);
      this.screen.add(Math.min(0.9, 0.42 + power * 0.1));
      navigator.vibrate?.(Math.round(20 + power * 10));
      this.nameBlast(name, flash, at);
      for (const element of [card, partner]) {
        element?.querySelector(".number-card")?.animate(
          [{ filter: "brightness(4) saturate(0)" }, { filter: "brightness(1.8)", offset: 0.4 }, { filter: "none" }],
          { duration: 300, easing: "steps(5, end)" },
        );
      }
      for (const other of others) {
        const [ox, oy] = this.locate(other);
        const push = (Math.sign(ox - at[0]) || 1) * Math.min(46, (22 + power * 7) * (190 / Math.max(120, Math.hypot(ox - at[0], oy - at[1]))));
        other.animate(
          [
            { transform: "none", composite: "add" },
            { transform: `translate(${push}px, -6px) rotate(${push * 0.28}deg)`, offset: 0.18, composite: "add" },
            { transform: "none", composite: "add" },
          ],
          { duration: 420, easing: "cubic-bezier(.2, .9, .3, 1)" },
        );
      }
    }, CHARGE_S * 1000));
  }

  /** The reaction's name, burnt into the middle of its explosion. */
  private nameBlast(name: string, color: string, [x, y]: readonly [number, number]): void {
    if (!this.canvas) return;
    const label = document.createElement("div");
    label.className = "fx-blast-name";
    label.setAttribute("aria-hidden", "true");
    label.textContent = name;
    label.style.left = `${x}px`;
    label.style.top = `${y}px`;
    label.style.setProperty("--blast", color);
    label.addEventListener("animationend", () => label.remove());
    this.canvas.after(label);
  }

  /** Stops cards, numbers, and particles for a beat, then runs what they were waiting for. */
  hitStop(ms: number, then: () => void): void {
    if (this.calm) {
      then();
      return;
    }
    const root = document.documentElement;
    this.field?.holdUntil(performance.now() + ms);
    root.dataset.hitstop = "";
    this.hitStopTimer = window.setTimeout(() => {
      delete root.dataset.hitstop;
      then();
    }, ms);
  }

  /** Two cards ram each other at their midpoint and shatter into crystals. */
  collide(a: Element | null, b: Element | null, power: number): void {
    if (this.calm || !a || !b) return;
    const [ax, ay] = this.locate(a);
    const [bx, by] = this.locate(b);
    for (const [card, dx, dy] of [[a, bx - ax, by - ay], [b, ax - bx, ay - by]] as const) {
      const backswing = `translate(${-dx * 0.12}px, ${-dy * 0.12 - 14}px)`;
      const impact = `translate(${dx / 2}px, ${dy / 2 - 18}px)`;
      card.animate(
        [
          { transform: "none", opacity: 1, composite: "add" },
          { transform: `${backswing} scale(1.06)`, opacity: 1, offset: 0.45, composite: "add" },
          { transform: `${impact} scale(1)`, opacity: 1, offset: 0.8, composite: "add" },
          { transform: `${impact} scale(.2)`, opacity: 0, composite: "add" },
        ],
        { duration: COLLIDE_MS / 0.8, easing: "ease-in", fill: "forwards" },
      );
    }
    window.setTimeout(() => {
      const x = (ax + bx) / 2;
      const y = (ay + by) / 2 - 18;
      this.field?.burst("shard", FX_THEMES.gold.colors, x, y, power);
      this.field?.burst("coin", FX_THEMES.gold.colors, x, y, power, this.wallet());
      this.arena?.hit(0.5, "#ffd36b");
      this.screen.add(0.28);
    }, COLLIDE_MS);
  }

  confetti(): void {
    if (!this.calm) this.field?.confetti(FX_THEMES.prism.colors);
  }

  private wallet(): readonly [number, number] | undefined {
    const wallet = document.querySelector(".mobile-run-rail-wallet");
    return wallet ? this.locate(wallet) : undefined;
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

  /** A strong effect takes over the whole screen. `strength` runs up to 1. */
  cast(theme: FxThemeId, duration: number, strength: number): void {
    if (this.calm || !this.hosts) return;
    const { motion, colors } = FX_THEMES[theme];
    castField(...this.hosts, motion, colors, duration, strength);
    this.arena?.hit(strength, colors[1]);
    this.screen.add(0.3 + strength * 0.35);
    navigator.vibrate?.(Math.round(30 * strength));
  }
}

export const fx = new FxDirector();

/** Backdrop behind the whole app and particle layer above it. Mount once. */
export function FxStage({ scene, calm }: { readonly scene: ArenaScene; readonly calm: boolean }) {
  const arenaRef = useRef<HTMLCanvasElement>(null);
  const particleRef = useRef<HTMLCanvasElement>(null);
  const backRef = useRef<HTMLDivElement>(null);
  const frontRef = useRef<HTMLDivElement>(null);

  useEffect(() => fx.attach(arenaRef.current!, particleRef.current!, [backRef.current!, frontRef.current!]), []);
  useEffect(() => {
    fx.setScene(scene);
    const color = sceneEdgeColor(scene);
    document.documentElement.style.setProperty("--scene-bg", color);
    let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (!meta) {
      meta = document.createElement("meta");
      meta.name = "theme-color";
      document.head.append(meta);
    }
    meta.content = color;
  }, [scene]);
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
        <div ref={backRef} className="fx-field-host" />
      </div>
      <div ref={frontRef} className="fx-field-host is-front" aria-hidden="true" />
      <canvas ref={particleRef} className="fx-particles" aria-hidden="true" />
    </>
  );
}
