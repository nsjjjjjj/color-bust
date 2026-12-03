"use client";

import type {
  CardColor,
  CardEnhancement,
  CardPackKind,
  DeckWorkKind,
  HandType,
  JokerId,
} from "../../lib/game/types";

export const MAYHEM_CARD_ART = "/art/mayhem-card.png";

export function cardFramePath(color: CardColor): string {
  return `/art/card-frame-${color}.png`;
}

export function modArtPath(jokerId: JokerId): string {
  return `/art/mods/${jokerId}.png`;
}

export function packArtPath(packKind: CardPackKind): string {
  if (packKind === "supply") return "/art/packs/standard.png";
  if (packKind === "glitch") return "/art/packs/premium.png";
  return `/art/packs/${packKind}.png`;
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

/* ── 4 Suit Emblems (modeled on og-mayhem-ui.png) ───────────────────────── */

const SUIT_SPRITES: Readonly<
  Record<
    CardColor,
    { readonly rows: readonly string[]; readonly palette: Readonly<Record<string, string>> }
  >
> = {
  red: {
    palette: {
      k: "#160708",
      d: "#b52620",
      r: "#ff4b3a",
      o: "#ff8c38",
      y: "#ffe06b",
    },
    rows: [
      ".......kk.......",
      "......krrk......",
      ".....krook......",
      "....krorork.....",
      "...kdroorork....",
      "...krrryrrrk....",
      "..kdrryyyrrdk...",
      "..krroyyyorrk...",
      ".kdrrryyyrdrdk..",
      ".krrkroyorkrrk..",
      ".kdrk.kork.rdk..",
      "..kdrk.kk.krdk..",
      "..kddrkkkkrrdk..",
      "...kddrrrrddk...",
      "....kkddddkk....",
      "......kkkk......",
    ],
  },
  yellow: {
    palette: {
      k: "#1a1204",
      d: "#c98512",
      g: "#ffc836",
      l: "#fff08a",
      w: "#fffbe0",
    },
    rows: [
      ".......kk.......",
      "......kggk......",
      "......kglk......",
      ".....kggllk.....",
      ".....kgglwk.....",
      "....kdgllwwk....",
      "..kkdggllwwgkk..",
      ".kgggglwwwlggdk.",
      ".kdggllwwwlggdk.",
      "..kkdggllwggkk..",
      "....kdgllggk....",
      ".....kdgggk.....",
      ".....kdggdk.....",
      "......kddk......",
      "......kddk......",
      ".......kk.......",
    ],
  },
  green: {
    palette: {
      k: "#07180d",
      d: "#1d7a42",
      g: "#39c96c",
      l: "#8df5a4",
      v: "#15572f",
    },
    rows: [
      ".......kk.......",
      "......kggk......",
      ".....kglggk.....",
      "....kglvgddk....",
      "...kglgvgdddk...",
      "..kgglgvgddddk..",
      "..kgglgvgddgdk..",
      ".kggglgvgddggdk.",
      ".kddgggvggddddk.",
      "..kddggvgddddk..",
      "..kdddgvgdddk...",
      "...kddgvgddk....",
      "....kddvgdk.....",
      ".....kdvdk......",
      "......kvk.......",
      ".......k........",
    ],
  },
  blue: {
    palette: {
      k: "#061321",
      d: "#1662a8",
      b: "#36a6ff",
      c: "#8ae0ff",
      w: "#e8fbff",
    },
    rows: [
      ".......kk.......",
      "......kbbk......",
      ".....kbcbdk.....",
      ".....kbcbdk.....",
      "....kbcbbddk....",
      "...kbcwbbdddk...",
      "...kbcwbbdddk...",
      "..kbbcwbbbdddk..",
      "..kbbcbbbbdddk..",
      "..kbbbbbbbdddk..",
      "..kdbbbbbbdddk..",
      "..kddbbbbddddk..",
      "...kddbbddddk...",
      "....kddddddk....",
      ".....kkkkkk.....",
      "................",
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

/* ── 7 Deck Lab Tool Emblems ────────────────────────────────────────────── */

const DECK_WORK_SPRITES: Readonly<
  Record<
    DeckWorkKind,
    { readonly rows: readonly string[]; readonly palette: Readonly<Record<string, string>> }
  >
> = {
  remove: {
    palette: {
      k: "#080b0e",
      s: "#9cb2ba",
      h: "#e6f4f7",
      d: "#4c5f68",
      r: "#ff4c44",
      o: "#ff9b4a",
      y: "#ffe875",
    },
    rows: [
      "................",
      "..kkk......kkk..",
      ".khhsk....kshhk.",
      ".khshk....khshk.",
      "..kshsk..kshsk..",
      "...kshskkshsk...",
      "....kddyyddk....",
      "..y..kdyydk..y..",
      ".ory.krrrrk.yro.",
      "....krdkkdrk....",
      "...krrk..krrk...",
      "..krrk....krrk..",
      "..krk......krk..",
      ".krrk......krrk.",
      ".kkk........kkk.",
      "................",
    ],
  },
  clone: {
    palette: {
      k: "#071014",
      c: "#45e2f0",
      b: "#177e99",
      w: "#e5fdff",
      d: "#0d2a33",
      g: "#8ef7ff",
    },
    rows: [
      "......kkkkkkkk..",
      ".....kcccccccck.",
      ".....kcdddddwck.",
      ".kkkkkkkkdddwck.",
      "kcccccccckddwck.",
      "kcddddddckddwck.",
      "kcddggddckddwck.",
      "kcddggddckddwck.",
      "kcddggddckddwck.",
      "kcddggddckbbwck.",
      "kcddddddckcccck.",
      "kcddddddckkkkk..",
      "kccbbbbcck......",
      "kkkkkkkkkk......",
      "................",
      "................",
    ],
  },
  recolor: {
    palette: {
      k: "#070c10",
      r: "#ff4e42",
      y: "#ffd847",
      g: "#46e07f",
      b: "#42b4ff",
      w: "#f6fbff",
      d: "#273740",
    },
    rows: [
      ".....kkkkkk.....",
      "...kkrrrrrrkk...",
      "..krrryyyyrrrk..",
      ".krrryyyyyyrrrk.",
      ".krrkyywwyykbbk.",
      "krrrkywwwwykbbbk",
      "krrrkwwwwwwkbbbk",
      "kgggkwwwwwwkbbbk",
      "kgggkwwwwwwkbbbk",
      "kgggkywwwwykbbbk",
      ".kggkggwwbbkbbk.",
      ".kggggggggbbbbk.",
      "..kggggggbbbbk..",
      "...kkggggbbkk...",
      ".....kkkkkk.....",
      "................",
    ],
  },
  "shift-up": {
    palette: {
      k: "#120d04",
      d: "#a66c11",
      g: "#ffca3a",
      l: "#fff28c",
      w: "#fffde3",
      c: "#5ce8ff",
    },
    rows: [
      ".......kk.......",
      "......kwwk......",
      ".....kwllwk.....",
      "....kwlgglwk....",
      "...kwlgggglwk...",
      "..kwlgggggglwk..",
      ".kwwggggggggwwk.",
      ".kkkdggggggdkkk.",
      "....kdggggdk....",
      "..c.kdgglgdk.c..",
      "....kdgglgdk....",
      "....kdgglgdk....",
      ".c..kddggddk..c.",
      "....kddddddk....",
      "....kkkkkkkk....",
      "................",
    ],
  },
  "shift-down": {
    palette: {
      k: "#080d18",
      d: "#2a4594",
      b: "#548bff",
      c: "#8ad4ff",
      w: "#e8f8ff",
      v: "#9f7aff",
    },
    rows: [
      "....kkkkkkkk....",
      "....kddddddk....",
      ".v..kddbbddk..v.",
      "....kdbbcbdk....",
      "....kdbbcbdk....",
      "..v.kdbbcbdk.v..",
      "....kdbbbbdk....",
      ".kkkdbbbbbbdkkk.",
      ".kccbbbbbbbbcck.",
      "..kccbbbbbbcck..",
      "...kccbbbbcck...",
      "....kccbbcck....",
      ".....kcccck.....",
      "......kwwk......",
      ".......kk.......",
      "................",
    ],
  },
  charge: {
    palette: {
      k: "#061017",
      m: "#537585",
      d: "#14536e",
      c: "#45e2f5",
      l: "#a8faff",
      w: "#efffff",
    },
    rows: [
      ".....kkkkkk.....",
      "....kmmmmmmk....",
      "...kkddddddkk...",
      "..kddccccccddk..",
      "..kdccclllccdk..",
      ".ckdccclwlccdkc.",
      "..kdccclwlccdk..",
      "..kdccclllccdk..",
      "..kdccccccccdk..",
      ".ckdccclllccdkc.",
      "..kdccclwlccdk..",
      "..kdccccccccdk..",
      "...kkddddddkk...",
      "....kmmmmmmk....",
      ".....kkkkkk.....",
      "................",
    ],
  },
  amplify: {
    palette: {
      k: "#140716",
      d: "#7a1d6c",
      p: "#ff57d2",
      l: "#ffb3eb",
      w: "#fff0fb",
      g: "#ffd84d",
    },
    rows: [
      ".....kkkkkk.....",
      "....kpppppdk....",
      "...kpplllppdk...",
      "..kppplwllppdk..",
      "..kpplwwwlppdk..",
      ".gkpplwwwlppdkg.",
      "..kpplllwlppdk..",
      "..kpppllllppdk..",
      "..kpppppppppdk..",
      "...kddddddddk...",
      "..kkggggggggkk..",
      "..kgddddddddgk..",
      "..kggddddddggk..",
      "..kkkkkkkkkkkk..",
      "................",
      "................",
    ],
  },
};

export function DeckWorkPixelArt({
  work,
  targetColor,
  className,
}: {
  readonly work: DeckWorkKind;
  readonly targetColor?: CardColor;
  readonly className?: string;
}) {
  const sprite = DECK_WORK_SPRITES[work];
  return (
    <span className={className ? `pixel-work-art ${className}` : "pixel-work-art"}>
      <PixelSprite rows={sprite.rows} palette={sprite.palette} className="pixel-work-svg" />
      {work === "recolor" && targetColor && (
        <span className={`pixel-work-swatch is-${targetColor}`} aria-hidden="true">
          <SuitPixelIcon color={targetColor} />
        </span>
      )}
    </span>
  );
}

/* ── 4 Card Enhancement Emblems (for Upgrade Pack) ──────────────────────── */

const ENHANCEMENT_SPRITES: Readonly<
  Record<
    CardEnhancement,
    { readonly rows: readonly string[]; readonly palette: Readonly<Record<string, string>> }
  >
> = {
  charged: DECK_WORK_SPRITES.charge,
  amplified: DECK_WORK_SPRITES.amplify,
  minted: {
    palette: {
      k: "#1a1204",
      d: "#a66c11",
      g: "#ffd23f",
      l: "#fff39c",
      w: "#fffce3",
    },
    rows: [
      "....kkkkkkkk....",
      "...kggggggggk...",
      "..kggllllllggk..",
      ".kggllwwwwllggk.",
      ".kgglwggggwlggk.",
      "kggllwgddgwllggk",
      "kggllwgdggwllggk",
      "kggllwgdggwllggk",
      "kggllwgddgwllggk",
      "kggllwggggwllggk",
      ".kggllwwwwllggk.",
      ".kgggllllllgggk.",
      "..kddggggggddk..",
      "...kddddddddk...",
      "....kkkkkkkk....",
      "................",
    ],
  },
  overclocked: {
    palette: {
      k: "#10061a",
      v: "#9f4bff",
      p: "#f266ff",
      y: "#ffe14d",
      w: "#ffffff",
      c: "#5ce8ff",
    },
    rows: [
      ".......kk.......",
      "......kppk......",
      ".....kpwwpk.....",
      "....kppwyyyk....",
      "...kvvpyyyyk....",
      "..kvvpyywwk..c..",
      ".kvvpyywwwyyk...",
      ".kvvppyyyyyvk...",
      "..kvvvppyyvk....",
      "..c..kpyyvk.....",
      "....kpyyvk......",
      "...kpyyvk.......",
      "...kpyvk........",
      "....kvk.........",
      ".....k..........",
      "................",
    ],
  },
};

export function EnhancementPixelArt({
  enhancement,
  className,
}: {
  readonly enhancement: CardEnhancement;
  readonly className?: string;
}) {
  const sprite = ENHANCEMENT_SPRITES[enhancement];
  return (
    <PixelSprite
      rows={sprite.rows}
      palette={sprite.palette}
      className={className ? `pixel-enhancement-svg ${className}` : "pixel-enhancement-svg"}
    />
  );
}

/* ── 9 Pattern Core Mini-Hand Diagrams ──────────────────────────────────── */

type PatternChip = {
  readonly rank: string;
  readonly color: CardColor;
  readonly accent?: boolean;
};

const PATTERN_PREVIEW: Readonly<Record<HandType, readonly PatternChip[]>> = {
  "high-card": [
    { rank: "9", color: "red", accent: true },
  ],
  pair: [
    { rank: "7", color: "red", accent: true },
    { rank: "7", color: "blue", accent: true },
  ],
  "two-pair": [
    { rank: "8", color: "red", accent: true },
    { rank: "8", color: "yellow", accent: true },
    { rank: "4", color: "green", accent: true },
    { rank: "4", color: "blue", accent: true },
  ],
  "three-of-a-kind": [
    { rank: "6", color: "red", accent: true },
    { rank: "6", color: "green", accent: true },
    { rank: "6", color: "blue", accent: true },
  ],
  straight: [
    { rank: "3", color: "red", accent: true },
    { rank: "4", color: "yellow", accent: true },
    { rank: "5", color: "green", accent: true },
    { rank: "6", color: "blue", accent: true },
    { rank: "7", color: "red", accent: true },
  ],
  flush: [
    { rank: "1", color: "blue", accent: true },
    { rank: "4", color: "blue", accent: true },
    { rank: "6", color: "blue", accent: true },
    { rank: "8", color: "blue", accent: true },
    { rank: "9", color: "blue", accent: true },
  ],
  "full-house": [
    { rank: "9", color: "red", accent: true },
    { rank: "9", color: "green", accent: true },
    { rank: "9", color: "blue", accent: true },
    { rank: "0", color: "yellow", accent: true },
    { rank: "0", color: "red", accent: true },
  ],
  "four-of-a-kind": [
    { rank: "0", color: "red", accent: true },
    { rank: "0", color: "yellow", accent: true },
    { rank: "0", color: "green", accent: true },
    { rank: "0", color: "blue", accent: true },
  ],
  "straight-flush": [
    { rank: "5", color: "yellow", accent: true },
    { rank: "6", color: "yellow", accent: true },
    { rank: "7", color: "yellow", accent: true },
    { rank: "8", color: "yellow", accent: true },
    { rank: "9", color: "yellow", accent: true },
  ],
};

export function PatternPixelArt({
  handType,
  className,
}: {
  readonly handType: HandType;
  readonly className?: string;
}) {
  const chips = PATTERN_PREVIEW[handType];
  return (
    <span
      className={className ? `pixel-pattern-art ${className}` : "pixel-pattern-art"}
      data-count={chips.length}
      aria-hidden="true"
    >
      <span className="pixel-pattern-cards">
        {chips.map((chip, index) => (
          <i key={`${chip.rank}-${chip.color}-${index}`} className={`is-${chip.color}`}>
            {chip.rank}
          </i>
        ))}
      </span>
      <span className="pixel-pattern-up">LV+</span>
    </span>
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
