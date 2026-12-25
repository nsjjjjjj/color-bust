/** The drawn instruments of the left rail: the output dial, the fuel and heat pipework, and the lamps. */

const CX = 127;
const CY = 120;
const SEGMENTS = 24;
/** From here on the dial is red: the core is about to melt through the goal. */
const DANGER = 0.82;

const onArc = (share: number, radius: number) => {
  const angle = Math.PI * (share - 1);
  return [Math.round(CX + Math.cos(angle) * radius), Math.round(CY + Math.sin(angle) * radius)] as const;
};

export const shortNumber = (value: number) =>
  value >= 1e9 ? `${Number((value / 1e9).toFixed(1))}B`
    : value >= 1e6 ? `${Number((value / 1e6).toFixed(1))}M`
      : value >= 1e3 ? `${Number((value / 1e3).toFixed(1))}K`
        : String(Math.round(value));

/** How far the round's output has come. `goal` is 0 between rounds: the needle rests and the scale is blank. */
export function OutputDial({ share, goal }: { readonly share: number; readonly goal: number }) {
  const full = share >= 1;
  return (
    <svg className={`rg-dial${full ? " is-full" : ""}`} viewBox="0 0 254 134" shapeRendering="crispEdges" aria-hidden="true">
      <rect x="4" y="3" width="246" height="128" fill="#0d1115" stroke="#c79a4b" strokeWidth="3" />
      <rect x="8" y="7" width="238" height="120" fill="#090d11" stroke="#59421a" strokeWidth="2" />
      {[[11, 10], [239, 10], [11, 120], [239, 120]].map(([x, y]) => <rect key={`${x}-${y}`} x={x} y={y} width="4" height="4" fill="#e8c678" />)}
      <path className="rg-dial-face" d="M 35 120 A 92 92 0 0 1 219 120 Z" />
      {Array.from({ length: SEGMENTS }, (_, index) => {
        const at = index / (SEGMENTS - 1);
        const [x, y] = onArc(at, 64);
        const lit = share > 0 && at <= share;
        const fill = lit ? (at >= DANGER ? "#ff3b2f" : at > 0.55 ? "#ffd36b" : "#ff6a1f") : at >= DANGER ? "#4a1b1d" : "#21282f";
        return <rect key={index} x={x - 3} y={y - 3} width="6" height="6" fill={fill} />;
      })}
      {Array.from({ length: 13 }, (_, index) => {
        const [x1, y1] = onArc(index / 12, index % 3 === 0 ? 74 : 80);
        const [x2, y2] = onArc(index / 12, 88);
        return <line key={index} x1={x1} y1={y1} x2={x2} y2={y2} stroke={index >= 10 ? "#ff5a47" : index <= 5 ? "#ffd36b" : "#7c7058"} strokeWidth={index % 3 === 0 ? 3 : 2} />;
      })}
      <g className="rg-dial-needle" style={{ rotate: `${Math.min(1, share) * 180}deg` }}>
        <line x1={CX} y1={CY} x2={CX - 76} y2={CY} stroke="#040608" strokeWidth="6" />
        <line x1={CX} y1={CY} x2={CX - 76} y2={CY} stroke="#ff5a47" strokeWidth="3" />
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
