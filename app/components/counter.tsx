"use client";

import { useState } from "react";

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
