"use client";

import type {
  CardColor,
  CardEnhancement,
  CardPackKind,
  CatalystId,
  CoatingId,
  DeckWorkKind,
  GameCard,
  HandType,
  JokerId,
  VoucherId,
} from "../../lib/game/types";


export function catalystArtPath(id: CatalystId): string {
  return `/art/catalysts/${id}.png`;
}

export function coatingArtPath(coating: CoatingId): string {
  return `/art/coatings/${coating}.png`;
}

/** The fuel capsule of a number card, without its digit. */
export function capsulePath(color: CardColor, rank: number): string {
  return `/art/cards/${color}-${rank}.png`;
}

/** The digit alone, for a layer above whatever covers the capsule. */
export function digitPath(rank: number): string {
  return `/art/cards/digit-${rank}.png`;
}

/** The whole face as one background, for the small cards in lists. */
export function cardFaceImage({ color, rank, enhancement }: Pick<GameCard, "color" | "rank" | "enhancement">): string {
  const caps = enhancement ? `url("/art/finish/enh-${enhancement}.png"), ` : "";
  return `url("${digitPath(rank)}"), ${caps}url("${capsulePath(color, rank)}")`;
}

export function modArtPath(jokerId: JokerId): string {
  return `/art/mods/${jokerId}.png`;
}

export function packArtPath(packKind: CardPackKind): string {
  if (packKind === "supply") return "/art/packs/standard.png";
  if (packKind === "glitch") return "/art/packs/premium.png";
  return `/art/packs/${packKind}.png`;
}

export function patternArtPath(handType: HandType): string {
  return `/art/patterns/${handType}.png`;
}

export function voucherArtPath(voucherId: VoucherId): string {
  return `/art/vouchers/${voucherId}.png`;
}

export function workArtPath(work: DeckWorkKind, targetColor?: CardColor): string {
  return `/art/works/${work === "recolor" ? `recolor-${targetColor ?? "red"}` : work}.png`;
}

export function enhancementArtPath(enhancement: CardEnhancement): string {
  const art = { charged: "charge", amplified: "amplify", minted: "minted", overclocked: "overclocked" } as const;
  return `/art/works/${art[enhancement]}.png`;
}

/**
 * Renders a compact pixel-grid matrix as crisp SVG rects.
 * Each character in `rows` maps to a hex color in `palette` ('.' or ' ' is transparent).
 */
function PixelSprite({
  rows,
  palette,
  className,
}: {
  readonly rows: readonly string[];
  readonly palette: Readonly<Record<string, string>>;
  readonly className?: string;
}) {
  const height = rows.length;
  const width = rows[0]?.length ?? 16;
  const rects: Array<{ x: number; y: number; w: number; fill: string }> = [];

  for (let y = 0; y < height; y += 1) {
    const row = rows[y];
    let x = 0;
    while (x < row.length) {
      const ch = row[x];
      const fill = palette[ch];
      if (!fill) {
        x += 1;
        continue;
      }
      let end = x + 1;
      while (end < row.length && row[end] === ch) end += 1;
      rects.push({ x, y, w: end - x, fill });
      x = end;
    }
  }

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      shapeRendering="crispEdges"
      aria-hidden="true"
      className={className}
    >
      {rects.map((rect, index) => (
        <rect
          key={index}
          x={rect.x}
          y={rect.y}
          width={rect.w}
          height={1}
          fill={rect.fill}
        />
      ))}
    </svg>
  );
}

/* ── 4 Suit Emblems (BLAZE / VOLT / VENOM / FROST) ──────────────────────── */

const SUIT_SPRITES: Readonly<
  Record<
    CardColor,
    { readonly rows: readonly string[]; readonly palette: Readonly<Record<string, string>> }
  >
> = {
  red: {
    palette: {
      k: "#160708",
      d: "#b52024",
      r: "#f03d32",
      o: "#ff8636",
      y: "#ffe066",
    },
    rows: [
      ".......kk.......",
      "......krrk......",
      ".....krork......",
      "....kdroork.....",
      "...kdrroork.....",
      "...krryoork.kk..",
      "..kdrryyrrkkork.",
      "..krroyyyrkrrk..",
      ".kdrroyyyorrrk..",
      ".krroyyyyoorrk..",
      ".kdrooyyyoorrdk.",
      ".kdrrrooyorrrdk.",
      "..kdrrrroorrdk..",
      "...kddrrrrddk...",
      "....kkddddkk....",
      "......kkkk......",
    ],
  },
  yellow: {
    palette: {
      k: "#1a1104",
      d: "#c47d0e",
      g: "#f7be22",
      l: "#ffe866",
      w: "#fffbe0",
    },
    rows: [
      "........kkkkkk..",
      ".......kggggwk..",
      "......kggllwwk..",
      ".....kggllwwk...",
      "....kdgllwwk....",
      "...kdgllwwkkkk..",
      "..kdgllwwwwllgk.",
      "..kdggggllwwgdk.",
      "...kkkkkllwgdk..",
      "......kglwwdk...",
      ".....kglwwdk....",
      "....kglwwdk.....",
      "...kglwddk......",
      "..kggddk........",
      "..kddk..........",
      "..kkk...........",
    ],
  },
  green: {
    palette: {
      k: "#071a0e",
      d: "#187a3c",
      g: "#30c45e",
      l: "#78f288",
      w: "#d4ffbe",
    },
    rows: [
      ".......kk.......",
      "......kllk..kk..",
      ".....kllggkkllk.",
      "....kglwggdkkk..",
      "...kglwgggddk...",
      "..kggllgggdddk..",
      "..kgglggggdddk..",
      ".kgglggwwwggddk.",
      ".kgglggwlgkgddk.",
      ".kgglggllggdddk.",
      ".kddggggggggddk.",
      "..kddggllggddk..",
      "..kdddggggdddk..",
      "...kddddddddk...",
      "....kkddddkk....",
      "......kkkk......",
    ],
  },
  blue: {
    palette: {
      k: "#061426",
      d: "#1862b8",
      b: "#36a2f5",
      c: "#8ae0ff",
      w: "#eefcff",
    },
    rows: [
      "......kkkk......",
      ".....kcwwck.....",
      "..kkk.kcck.kkk..",
      ".kbwbkkcckkbwbk.",
      ".kbbcbkcckbcbbk.",
      "..kkbbkwwkbbkk..",
      "kk..kckwwkck..kk",
      "kwwkccwwwwcckwwk",
      "kwwkccwwwwcckwwk",
      "kk..kckwwkck..kk",
      "..kkbbkwwkbbkk..",
      ".kbbcbkcckbcbbk.",
      ".kbwbkkcckkbwbk.",
      "..kkk.kcck.kkk..",
      ".....kcwwck.....",
      "......kkkk......",
    ],
  },
};

export function SuitPixelIcon({
  color,
  className,
}: {
  readonly color: CardColor;
  readonly className?: string;
}) {
  const sprite = SUIT_SPRITES[color];
  return (
    <PixelSprite
      rows={sprite.rows}
      palette={sprite.palette}
      className={className ? `pixel-suit-icon ${className}` : "pixel-suit-icon"}
    />
  );
}

/* ── Reward Clear Trophy Emblem ─────────────────────────────────────────── */

const CLEAR_TROPHY_ROWS = [
  "................",
  "....kkkkkkkk....",
  "..kkggggggggkk..",
  ".kgkggggggggkgk.",
  ".kgkggwwwwggkgk.",
  ".kggkggllggkggk.",
  "..kggkggggkggk..",
  "...kkddggddkk...",
  ".....kdggdk.....",
  "......kggk......",
  ".....kggggk.....",
  "....kggllggk....",
  "...kddddddddk...",
  "...kkkkkkkkkk...",
  "................",
  "................",
] as const;

const CLEAR_TROPHY_PALETTE = {
  k: "#1b1404",
  d: "#9c660c",
  g: "#f7c73b",
  l: "#ffec8a",
  w: "#fffce3",
} as const;

export function ClearBadgePixelArt({ className }: { readonly className?: string }) {
  return (
    <PixelSprite
      rows={CLEAR_TROPHY_ROWS}
      palette={CLEAR_TROPHY_PALETTE}
      className={className ? `pixel-clear-trophy ${className}` : "pixel-clear-trophy"}
    />
  );
}

/* ── Shop Reactor Control Icons ─────────────────────────────────────────── */

const REACTOR_CORE_ROWS = [
  "....kkkkkkkk....",
  "..kksshhhhsskk..",
  ".kskbkddddkbksk.",
  ".ksdkkooookkdsk.",
  "kshdkooyyookdhsk",
  "kshkoyywwyyokhsk",
  "ksdkoywwwwyokdsk",
  "ksdkoywwwwyokdsk",
  "ksdkoywwwwyokdsk",
  "ksdkoywwwwyokdsk",
  "kshkoyywwyyokhsk",
  "kshdkooyyookdhsk",
  ".ksdkkooookkdsk.",
  ".kskbkddddkbksk.",
  "..kksshhhhsskk..",
  "....kkkkkkkk....",
] as const;

const REACTOR_CORE_PALETTE = {
  k: "#0b0d10",
  d: "#272e34",
  s: "#525e67",
  h: "#8b98a2",
  b: "#c79a4b",
  o: "#ff6a1f",
  y: "#ffd36b",
  w: "#fff6dc",
} as const;

export function ReactorCoreIcon({ className }: { readonly className?: string }) {
  return (
    <PixelSprite
      rows={REACTOR_CORE_ROWS}
      palette={REACTOR_CORE_PALETTE}
      className={className}
    />
  );
}

const SUPPLY_HATCH_ROWS = [
  ".kkkkkkkkkkkkkk.",
  "kshhhhhhhhhhhhsk",
  "ksdccccccccccdsk",
  "ksdkvvvvvvvvvksk",
  "ksdkvvcllllvvksk",
  "ksdkvlcvvvllvksk",
  "ksdkvvcvvvvlvksk",
  "ksdkvvvvvvvvvksk",
  "ksdkvvvvvvvvvksk",
  "ksdklvvvvcvvvksk",
  "ksdkllvvvclvvksk",
  "ksdkvllllcvvvksk",
  "ksdkvvvvvvvvvksk",
  "ksdccccccccccdsk",
  "kssssssssssssssk",
  ".kkkkkkkkkkkkkk.",
] as const;

const SUPPLY_HATCH_PALETTE = {
  k: "#0b0d10",
  v: "#10191f",
  d: "#28323a",
  s: "#505d67",
  h: "#8c9ba6",
  c: "#2d93a3",
  l: "#7ce8f5",
} as const;

export function SupplyHatchIcon({ className }: { readonly className?: string }) {
  return (
    <PixelSprite
      rows={SUPPLY_HATCH_ROWS}
      palette={SUPPLY_HATCH_PALETTE}
      className={className}
    />
  );
}
