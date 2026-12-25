/** The drawn instruments of the left rail: the output dial, the fuel and heat pipework, and the lamps. */

import type { CSSProperties } from "react";

import { DIAL_BURST, dialHeat, needleAngle } from "../../lib/ui/dial";

const CX = 127;
const CY = 120;
const SEGMENTS = 24;
/** From here on the dial is red: the core is about to melt through the goal. */
const DANGER = 0.82;

const NEEDLE = `M${CX} ${CY}H${CX - 76}`;
const NEEDLE_BENT = `M${CX} ${CY}h-38l-14 -9 -10 5 -12 -10`;

const onArc = (share: number, radius: number) => {
  const angle = Math.PI * (share - 1);
  return [Math.round(CX + Math.cos(angle) * radius), Math.round(CY + Math.sin(angle) * radius)] as const;
};

export const shortNumber = (value: number) =>
  value >= 1e9 ? `${Number((value / 1e9).toFixed(1))}B`
    : value >= 1e6 ? `${Number((value / 1e6).toFixed(1))}M`
      : value >= 1e3 ? `${Number((value / 1e3).toFixed(1))}K`
        : String(Math.round(value));

/** The dial's glass in pieces: where each lies and where it flies. */
const SHARDS = [
  ["44,112 62,70 78,100", -95, -30, -160],
  ["62,70 92,40 96,78", -70, -88, 210],
  ["92,40 127,28 118,70", -22, -120, -260],
  ["127,28 164,42 140,74", 34, -112, 190],
  ["164,42 194,72 160,82", 88, -74, -220],
  ["194,72 212,114 176,102", 112, -18, 170],
  ["96,78 118,70 110,108", -48, 62, 240],
  ["140,74 160,82 150,112", 58, 70, -200],
] as const;

/**
 * How far the round's output has come. `goal` is 0 between rounds: the needle rests and the scale is blank.
 * Past the goal the needle runs on, round and round over the panel, until the dial bursts.
 */
export function OutputDial({ share, goal }: { readonly share: number; readonly goal: number }) {
  const heat = dialHeat(share);
  const burst = heat >= DIAL_BURST;
  return (
    <svg className={`rg-dial${heat ? " is-full" : ""}`} data-heat={heat} viewBox="0 0 254 134" shapeRendering="crispEdges" aria-hidden="true">
      <rect x="4" y="3" width="246" height="128" fill="#0d1115" stroke="#c79a4b" strokeWidth="3" />
      <rect x="8" y="7" width="238" height="120" fill="#090d11" stroke="#59421a" strokeWidth="2" />
      {[[11, 10], [239, 10], [11, 120], [239, 120]].map(([x, y]) => <rect key={`${x}-${y}`} x={x} y={y} width="4" height="4" fill="#e8c678" />)}
      <path className="rg-dial-face" d="M 35 120 A 92 92 0 0 1 219 120 Z" />
      {Array.from({ length: SEGMENTS }, (_, index) => {
        const at = index / (SEGMENTS - 1);
        const [x, y] = onArc(at, 64);
        const lit = share > 0 && at <= share;
        // The second lap turns the scale white hot.
        const fill = share > 1 && at <= share - 1 ? "#fff2b2" : lit ? (at >= DANGER ? "#ff3b2f" : at > 0.55 ? "#ffd36b" : "#ff6a1f") : at >= DANGER ? "#4a1b1d" : "#21282f";
        return <rect key={index} x={x - 3} y={y - 3} width="6" height="6" fill={fill} />;
      })}
      {Array.from({ length: 13 }, (_, index) => {
        const [x1, y1] = onArc(index / 12, index % 3 === 0 ? 74 : 80);
        const [x2, y2] = onArc(index / 12, 88);
        return <line key={index} x1={x1} y1={y1} x2={x2} y2={y2} stroke={index >= 10 ? "#ff5a47" : index <= 5 ? "#ffd36b" : "#7c7058"} strokeWidth={index % 3 === 0 ? 3 : 2} />;
      })}
      {burst && (
        <g className="rg-dial-cracks" fill="none" stroke="#040608" strokeWidth="3">
          <path d="M127 74 108 58 96 62 72 44M108 58 104 38 92 26M127 74 150 54 176 56 190 40M150 54 156 30M127 74 98 88 70 84 48 98M127 74 160 92 196 88" />
          <path stroke="#ffe9c4" strokeWidth="1" d="M128 73 109 57 97 61 73 43M109 57 105 37M128 73 151 53 177 55M128 73 99 87 71 83M128 73 161 91 197 87" />
        </g>
      )}
      <g className="rg-dial-needle" style={{ rotate: `${needleAngle(share)}deg` }}>
        {/* The trembling sits inside: on the turned group itself the browser would paint it unturned. */}
        <g className="rg-dial-tremble">
          <path d={burst ? NEEDLE_BENT : NEEDLE} fill="none" stroke="#040608" strokeWidth="6" />
          <path d={burst ? NEEDLE_BENT : NEEDLE} fill="none" stroke={heat >= 3 ? "#ffe9a8" : heat >= 2 ? "#ff9a3c" : "#ff5a47"} strokeWidth="3" />
        </g>
      </g>
      <rect x={CX - 8} y={CY - 8} width="16" height="13" fill="#8b6424" stroke="#e8c678" strokeWidth="2" />
      <rect x={CX - 3} y={CY - 4} width="6" height="5" fill="#ffd36b" />
      {goal > 0 && (
        <g className="rg-dial-scale">
          <text x="17" y="117" fill="#b5a88f">0</text>
          <text x={CX} y="21" fill="#d9b05b" textAnchor="middle">{shortNumber(goal / 2)}</text>
          <text x="238" y="117" fill="#ff7c6e" textAnchor="end">{shortNumber(goal)}</text>
        </g>
      )}
      {heat >= 2 && (
        <g className="rg-dial-smoke">
          {[58, 96, 127, 160, 198].map((x, index) => <rect key={x} x={x - 5} y={44 - (index % 2) * 14} width="11" height="11" style={{ "--n": index } as CSSProperties} />)}
        </g>
      )}
      {/* Every further burst throws the pieces again. */}
      {burst && (
        <g className="rg-dial-shards" key={heat}>
          <circle cx={CX} cy="80" r="40" />
          {SHARDS.map(([points, x, y, turn]) => <polygon key={points} points={points} style={{ "--x": `${x}px`, "--y": `${y}px`, "--turn": `${turn}deg` } as CSSProperties} />)}
        </g>
      )}
    </svg>
  );
}

/** Fuel fills the tank on the left, heat climbs the thermometer on the right, and the valve multiplies them. */
export function MixPipes({ fuel, heat }: { readonly fuel: number; readonly heat: number }) {
  // Both rise fast at first and never overflow, whatever a late core adds.
  const tank = Math.round(64 * (fuel > 0 ? Math.max(0.08, 1 - Math.exp(-fuel / 160)) : 0));
  const mercury = Math.round(42 * (heat > 0 ? Math.max(0.08, 1 - Math.exp(-heat / 14)) : 0));
  return (
    <svg className="rg-pipes" viewBox="0 0 256 80" shapeRendering="crispEdges" aria-hidden="true">
      <rect x="48" y="35" width="160" height="10" fill="#232a31" stroke="#6b5020" strokeWidth="2" />
      <rect x="50" y="38" width="62" height="4" fill={tank ? "#3cb5c7" : "#1c3a42"} />
      <rect x="144" y="38" width="62" height="4" fill={mercury ? "#ff6a1f" : "#4a2416"} />
      <rect x="54" y="31" width="6" height="18" fill="#6b5020" stroke="#c79a4b" />
      <rect x="196" y="31" width="6" height="18" fill="#6b5020" stroke="#c79a4b" />
      <rect x="6" y="4" width="44" height="72" fill="#0a0f14" stroke="#c79a4b" strokeWidth="2" />
      <rect x="10" y="8" width="36" height="64" fill="#0e171d" />
      <rect className="rg-level" x="10" y={72 - tank} width="36" height={tank} fill="#185c6b" />
      {tank > 0 && <rect className="rg-level" x="10" y={72 - tank} width="36" height="3" fill="#7af0ff" />}
      {[20, 38, 56].map((y) => <rect key={y} x="12" y={y} width="8" height="2" fill="#7af0ff" opacity=".55" />)}
      <rect x="110" y="20" width="36" height="40" fill="#1b1710" stroke="#c79a4b" strokeWidth="2" />
      <rect x="114" y="24" width="28" height="32" fill="#0d0f12" stroke="#5c441c" />
      <path d="M120 32h4v4h-4zM124 36h4v8h-4zM128 36h4v8h-4zM132 32h4v4h-4zM120 44h4v4h-4zM132 44h4v4h-4z" fill="#ffd36b" />
      <rect x="206" y="4" width="44" height="72" fill="#120b09" stroke="#c79a4b" strokeWidth="2" />
      <rect x="222" y="10" width="12" height="46" fill="#1c120e" stroke="#6b4430" strokeWidth="2" />
      <rect className="rg-level" x="224" y={54 - mercury} width="8" height={mercury} fill="#ff5a1f" />
      <rect x="219" y="53" width="18" height="17" fill={mercury ? "#d9381e" : "#54231a"} stroke="#c79a4b" strokeWidth="2" />
      <rect x="222" y="56" width="4" height="4" fill={mercury ? "#fff2b2" : "#8a5a45"} />
      {[16, 28, 40].map((y) => <rect key={y} x="238" y={y} width="6" height="2" fill="#ff8c42" opacity=".7" />)}
    </svg>
  );
}

/** One lamp per turn left. `rack` is how many the round normally starts with. */
export function Lamps({ left, rack, kind }: { readonly left: number; readonly rack: number; readonly kind: "ignite" | "vent" }) {
  return (
    <span className={`rg-lamps-row is-${kind}`} aria-hidden="true">
      {Array.from({ length: Math.min(8, Math.max(left, rack)) }, (_, index) => <i key={index} className={index < left ? "is-lit" : undefined} />)}
    </span>
  );
}
