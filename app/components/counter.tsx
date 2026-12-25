"use client";

import { useEffect, useRef, useState } from "react";

/**
 * A number that says how it changed: every spend or gain pins a small −1 or
 * +3¢ tag above it for a moment, so players see what an action costs.
 */
export function Counter({ value, unit = "" }: { readonly value: number; readonly unit?: string }) {
  const [seen, setSeen] = useState({ value, change: 0, count: 0 });
  if (seen.value !== value) setSeen({ value, change: value - seen.value, count: seen.count + 1 });
  const { change, count } = seen;
  return (
    <span className="counter">
      <span className={count ? "counter__value is-changed" : "counter__value"} key={count}>{value.toLocaleString()}{unit}</span>
      {count > 0 && (
        <span className={`counter__tag ${change < 0 ? "is-spent" : "is-gained"}`} key={`tag-${count}`} aria-hidden="true">
          {change < 0 ? "−" : "+"}{Math.abs(change).toLocaleString()}{unit}
        </span>
      )}
    </span>
  );
}

/** How long a gain spins the wallet: every coin is seen, but a big payout does not drag. */
const spinTime = (gain: number) => Math.min(1100, 260 + gain * 55);

/** The first coin needs this long to reach the wallet. */
const COIN_FLIGHT_MS = 200;

/** The wallet. Gains spin the number up coin by coin; what is spent still pins a tag. */
export function MoneyCounter({ value, onTick }: { readonly value: number; readonly onTick?: (progress: number, last: boolean) => void }) {
  const [shown, setShown] = useState(value);
  const shownRef = useRef(value);
  const tickRef = useRef(onTick);
  useEffect(() => { tickRef.current = onTick; }, [onTick]);
  const [seen, setSeen] = useState({ value, spent: 0, count: 0 });
  if (seen.value !== value) setSeen({ value, spent: Math.max(0, seen.value - value), count: seen.count + 1 });

  useEffect(() => {
    const from = shownRef.current;
    const gain = value - from;
    const show = (next: number) => {
      shownRef.current = next;
      setShown(next);
    };
    const calm = document.querySelector(".app-shell.reduced-motion") || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let frame = 0;
    // Spending lands at once, even while an earlier gain is still spinning.
    if (seen.spent > 0 || gain <= 0 || calm) {
      frame = requestAnimationFrame(() => show(value));
      return () => cancelAnimationFrame(frame);
    }
    let startedAt = 0;
    const spin = (now: number) => {
      startedAt ||= now;
      const progress = Math.min(1, Math.max(0, now - startedAt - COIN_FLIGHT_MS) / spinTime(gain));
      // Starts fast and clicks into place.
      const next = from + Math.round(gain * (1 - (1 - progress) ** 2));
      if (next !== shownRef.current) {
        show(next);
        tickRef.current?.((next - from) / gain, next === value);
      }
      if (next !== value) frame = requestAnimationFrame(spin);
    };
    frame = requestAnimationFrame(spin);
    return () => cancelAnimationFrame(frame);
  }, [seen.spent, value]);

  const digits = [...shown.toLocaleString()];
  return (
    <span className={`counter${shown < value ? " is-spinning" : ""}`} aria-label={`${value}¢`}>
      <span className="counter__value counter__reels" aria-hidden="true">
        {digits.map((digit, index) => <i key={`${digits.length - index}-${digit}`}>{digit}</i>)}<i>¢</i>
      </span>
      {seen.spent > 0 && (
        <span className="counter__tag is-spent" key={`tag-${seen.count}`} aria-hidden="true">−{seen.spent.toLocaleString()}¢</span>
      )}
    </span>
  );
}
