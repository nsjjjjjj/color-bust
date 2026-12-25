"use client";

import { createPortal } from "react-dom";
import { useEffect, useRef } from "react";
import type { ReactionId } from "../../lib/game/reactions";
import { ArenaRenderer } from "./arena";
import { BLAST_LOOKS, CHARGE_S } from "./blast";
import { castField } from "./field";
import { playFinale, type Finale } from "./finale";
import { boxOf } from "./flights";
import { ParticleField } from "./particles";
import { FX_THEMES, sceneEdgeColor, type ArenaScene, type FxThemeId } from "./themes";

export interface FxHit {
  /** Screen shake, 0 to 1. Below BIG_SHAKE the screen stands still and the rest of the hit stays small. */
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
/** Only a big moment moves the whole screen; everything else answers where it happens. */
const BIG_SHAKE = 0.5;
const SMALL_SURGE = 0.5;
const SMALL_POWER = 0.7;
/** How far the view leans in on a hand per level of heat; the last blow throws it back out. */
const LEAN = 0.011;
/** And how far a long run of steps pulls it in, whatever the steps are worth. */
const RUN_LEAN = 0.026;
/** From the third reaction of a chain on, the screen feels it. */
const BIG_CHAIN_POWER = 2.2;
const MAX_OFFSET_PX = 15;
const MAX_TILT_DEG = 1.1;

/** Accumulating, decaying shake. The square keeps small hits subtle and stacks big ones. */
class ScreenShake {
  private trauma = 0;
  private punch = 0;
  private lean = 0;
  private leanTo = 0;
  private frame = 0;
  private last = 0;
  private target: HTMLElement | null = null;

  add(amount: number): void {
    this.trauma = Math.min(1, this.trauma + amount);
    this.punch = Math.min(1, this.punch + amount * 0.8);
    this.wake();
  }

  /** Slowly pushes the view in, and holds it there until told otherwise. */
  leanIn(amount: number): void {
    this.leanTo = amount;
    if (amount || this.lean) this.wake();
  }

  private wake(): void {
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
    this.lean += (this.leanTo - this.lean) * (1 - Math.exp(-dt * (this.leanTo ? 3 : 14)));
    if (!target?.isConnected || (this.trauma === 0 && this.punch < 0.01 && !this.leanTo && this.lean < 0.0005)) {
      this.stop();
      return;
    }
    const strength = this.trauma ** 2 * Math.min(1, Math.max(0.5, target.clientHeight / 800));
    const t = now / 1000;
    const x = Math.sin(t * 71) * 0.6 + Math.sin(t * 113 + 1.3) * 0.4;
    const y = Math.sin(t * 83 + 2.1) * 0.6 + Math.sin(t * 127 + 0.4) * 0.4;
    target.style.translate = `${(x * strength * MAX_OFFSET_PX).toFixed(2)}px ${(y * strength * MAX_OFFSET_PX).toFixed(2)}px`;
    target.style.rotate = `${(Math.sin(t * 59 + 0.7) * strength * MAX_TILT_DEG).toFixed(3)}deg`;
    target.style.scale = (1 + this.lean + this.punch * 0.02).toFixed(4);
    this.frame = requestAnimationFrame(this.tick);
  };

  stop(): void {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.trauma = 0;
    this.punch = 0;
    this.lean = 0;
    this.leanTo = 0;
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
  private finale: Finale | null = null;
  /** How hot the hand on the table runs, 0 to 5; big blows are as much larger. */
  private rage = 0;
  /** How far the run of scoring steps has come, 0 to 1. */
  private run = 0;
  private readonly blastTimers = new Set<number>();
  private scene: ArenaScene = "menu";

  attach(arena: HTMLCanvasElement, particles: HTMLCanvasElement, hosts: readonly [HTMLElement, HTMLElement]): () => void {
    this.arena = new ArenaRenderer(arena);
    this.field = new ParticleField(particles, () => [...document.querySelectorAll(".rg-output, .rg-mix")].map((panel) => this.edges(panel)));
    this.canvas = particles;
    this.hosts = hosts;
    this.arena.setScene(this.scene);
    this.arena.setStill(this.calm);
    return () => {
      this.arena?.dispose();
      this.field?.dispose();
      this.finale?.stop();
      this.finale = null;
      this.screen.stop();
      this.setChain(0);
      this.setRun(0);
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
    const big = shake >= BIG_SHAKE;
    this.arena?.hit(big ? surge : surge * SMALL_SURGE, color ?? style?.colors[1] ?? "#ffffff");
    if (big) this.screen.add(shake);
    if (style && from) {
      const [x, y] = this.locate(from);
      this.field?.burst(style.motion, style.colors, x, y, big ? power * (1 + this.rage * 0.15) : power * SMALL_POWER, this.wallet());
    }
    if (big) navigator.vibrate?.(Math.round(shake * 40));
  }

  private edges(panel: Element): readonly [number, number, number, number] {
    const [x, y] = this.locate(panel);
    const { offsetWidth: w, offsetHeight: h } = panel as HTMLElement;
    return [x - w / 2, y - h / 2, w, h];
  }

  /** The dark before a great sum breaks out of `from`; `kept` panels stay lit. `level` as in `blowUp`. */
  inhale(from: Element | null, kept: readonly (Element | null)[], theme: FxThemeId, level: number): void {
    if (this.calm || !this.hosts || !from) return;
    this.finale?.stop();
    const { x, y, width, height } = boxOf(from);
    this.finale = playFinale(this.hosts[1], [x + width / 2, y + height / 2], kept.flatMap((panel) => (panel ? [boxOf(panel)] : [])), FX_THEMES[theme].colors, level);
  }

  /**
   * The sum of a hand that covers the whole goal alone (3), several goals (4), or
   * many (5) breaks out of its panel. Everything on the table jumps away from it,
   * and `aftershock` runs with every blast that follows.
   */
  blowUp(from: Element | null, themes: readonly FxThemeId[], level: number, aftershock: (index: number) => void): void {
    if (this.calm || !from) return;
    const [left, top, width, height] = this.edges(from);
    const [x, y] = [left + width, top + height / 2];
    const palettes = [...themes, "forge" as const].map((theme) => FX_THEMES[theme].colors);
    this.screen.leanIn(0);
    this.screen.add(1);
    this.arena?.hit(1.2, palettes[0][1]);
    this.finale?.blow();
    this.finale = null;
    this.field?.erupt(x, y, palettes, level, true);
    navigator.vibrate?.(level >= 4 ? [70, 50, 90] : 60);

    for (const piece of document.querySelectorAll<HTMLElement>(".deck-game-shell :is(.deck-played-card .number-card, .deck-hand-card, .modifier-rail-slot, .deck-pile-draw)")) {
      const [px, py] = this.locate(piece);
      const away = Math.hypot(px - x, py - y) || 1;
      const push = (4 + level * 3) * Math.max(0.5, Math.min(1.4, piece.offsetHeight / 130));
      piece.animate(
        [
          { transform: "none", composite: "add" },
          { transform: `translate(${((px - x) / away) * push}px, ${((py - y) / away) * push - push}px) rotate(${(Math.random() - 0.5) * level * 5}deg)`, offset: 0.2, easing: "ease-out", composite: "add" },
          { transform: "translate(0, 3px)", offset: 0.72, easing: "ease-in", composite: "add" },
          { transform: "none", composite: "add" },
        ],
        { duration: 420 + level * 40, delay: Math.min(220, away * 0.32) },
      );
    }

    const { clientWidth: w, clientHeight: h } = this.canvas!;
    for (let index = 0; index < (level - 3) * 3; index += 1) {
      this.blastTimers.add(window.setTimeout(() => {
        const side = index % 2 ? 0.7 + Math.random() * 0.25 : 0.36 + Math.random() * 0.25;
        this.field?.erupt(w * side, h * (0.2 + Math.random() * 0.6), [palettes[index % palettes.length]], 1);
        this.arena?.hit(0.6, palettes[index % palettes.length][1]);
        this.screen.add(0.55);
        aftershock(index);
      }, 260 + index * 170));
    }
  }

  /** A few sparks run from what gave something to the box that counts it. */
  send(from: Element | null, to: Element | null, theme: FxThemeId, count: number): void {
    if (this.calm || !from || !to) return;
    this.field?.send(this.locate(from), this.locate(to), FX_THEMES[theme].colors, count);
  }

  /** A panel spits sparks from its edges. */
  flare(panel: Element | null, theme: FxThemeId, power: number): void {
    if (this.calm || !panel) return;
    this.field?.flare(this.edges(panel), FX_THEMES[theme].colors, power >= 1 ? power : power * SMALL_POWER);
  }

  /**
   * How hot the hand runs, 0 to 5: every level throws more kinds of things about,
   * more often and faster, and the view leans further in. 0 ends it.
   */
  setRage(level: number, themes: readonly FxThemeId[] = [], cards: ArrayLike<Element> = [], board?: Element | null): void {
    const root = document.documentElement;
    const next = this.calm || !cards.length || !board || !themes.length ? 0 : level;
    this.rage = next;
    this.screen.leanIn(Math.max(next * LEAN, this.calm ? 0 : this.run * RUN_LEAN));
    if (!next) {
      // Still set only when the hand was broken off in the dark.
      this.finale?.stop();
      this.finale = null;
      delete root.dataset.rage;
      this.field?.setStorm(null);
      return;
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
      board: this.edges(board!),
    });
  }

  /** A long run of scoring steps draws the view in little by little; 0 lets go of it. */
  setRun(share: number): void {
    this.run = share;
    this.screen.leanIn(this.calm ? 0 : Math.max(this.rage * LEAN, share * RUN_LEAN));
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
  detonate({ reaction, card, partner, others, themes, power }: FxDetonation, boom: () => void): void {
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
      reaction, at, power: power * 0.8, size,
      sources: ends.map((from, index) => [from, FX_THEMES[themes[index]].colors] as const),
      others: others.map((other) => this.locate(other)),
    });
    this.blastTimers.add(window.setTimeout(() => {
      boom();
      const big = power >= BIG_CHAIN_POWER;
      this.arena?.hit(big ? 0.8 : 0.3, flash);
      if (big) {
        this.screen.add(BIG_SHAKE);
        navigator.vibrate?.(Math.round(20 + power * 10));
      }
      for (const element of [card, partner]) {
        element?.querySelector(".number-card")?.animate(
          [{ filter: "brightness(2)" }, { filter: "brightness(1.4)", offset: 0.4 }, { filter: "none" }],
          { duration: 300, easing: "steps(5, end)" },
        );
      }
      for (const other of others) {
        const [ox, oy] = this.locate(other);
        const push = (Math.sign(ox - at[0]) || 1) * Math.min(24, (9 + power * 4) * (190 / Math.max(120, Math.hypot(ox - at[0], oy - at[1]))));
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
      this.arena?.hit(0.2, "#ffd36b");
    }, COLLIDE_MS);
  }

  confetti(): void {
    if (!this.calm) this.field?.confetti(FX_THEMES.prism.colors);
  }

  private wallet(): readonly [number, number] | undefined {
    const wallet = document.querySelector(".rg-wallet");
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
    this.arena?.hit(strength * 0.6, colors[1]);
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

  const backdrop = (
    <div className="fx-backdrop" aria-hidden="true">
      <canvas ref={arenaRef} className="fx-arena" />
      <div ref={backRef} className="fx-field-host" />
    </div>
  );

  return (
    <>
      {/* Outside the shell: phones cut a fixed shell off at their status bar, and the backdrop has to pass under it. */}
      {typeof document === "undefined" ? backdrop : createPortal(backdrop, document.body)}
      <div ref={frontRef} className="fx-field-host is-front" aria-hidden="true" />
      <canvas ref={particleRef} className="fx-particles" aria-hidden="true" />
    </>
  );
}
