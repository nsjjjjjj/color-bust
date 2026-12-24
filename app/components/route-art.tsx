"use client";

import type { BossId, SkipTagId } from "../../lib/game/types";

interface PixelGrid {
  readonly rows: readonly string[];
  readonly palette: Readonly<Record<string, string>>;
}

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

/* ── 5 Menacing 24x24 Boss Portraits ───────────────────────────────────── */

const BOSS_PLACEHOLDER: PixelGrid = { palette: { k: "#888888" }, rows: Array.from({ length: 24 }, () => "k".repeat(24)) };

const BOSS_SPRITES: Readonly<Record<BossId, PixelGrid>> = {
  // Crowned porcelain mask with glowing crimson eyes and a stitched/sealed mouth
  "mute-queen": {
    palette: {
      k: "#10060a",
      g: "#f2c144",
      l: "#fff09c",
      a: "#9e6b16",
      r: "#ff3b4e",
      d: "#7a1426",
      m: "#e8dfd5",
      s: "#b8aba2",
      v: "#6b5f66",
      p: "#3b172c",
      w: "#ffffff",
      x: "#24141c",
    },
    rows: [
      "....k......kk......k....",
      "...kgk....kllk....kgk...",
      "...kglk..kgrrgk..klgk...",
      "..kgglgkkggllggkkglggk..",
      "..kggllgglgggglggllggk..",
      "..kaggggggrrrrggggggak..",
      "..kdaaaaaaaaaaaaaaaadk..",
      "..kddddddddddddddddddk..",
      ".kpkmmmmmmmmmmmmmmmmkpk.",
      ".kpkmmmmmssssssmmmmmkpk.",
      ".kpkmmmkxxxxxxxxkmmmkpk.",
      ".kpkmmkxrwrkkxrwkmmmkpk.",
      ".kpkmmkxrdrkkxrdkmmmkpk.",
      ".kpkmmmkkxxmmxxkkmmmkpk.",
      ".kpkmmmmmmmmmmmmmmmmkpk.",
      "..kpkmmmmssmmssmmmmkpk..",
      "..kpkmmxkkkkkkkkxmmkpk..",
      "...kpkmmxkggggkxmmkpk...",
      "...kpkmmxkgxxgkxmmkpk...",
      "....kpkmmxkkkkxmmkpk....",
      "....kppkmmssssmmkppk....",
      "...kppddkmmmmmmkddppk...",
      "..kppddddkkkkkkddddppk..",
      "..kkkkkkkkkkkkkkkkkkkk..",
    ],
  },

  // Gear / Ouroboros mechanical golem with glowing furnace eyes
  "loop-crusher": {
    palette: {
      k: "#0e0906",
      b: "#8c5c2b",
      o: "#c98536",
      y: "#ffcf56",
      f: "#ff5c26",
      w: "#fff6c2",
      s: "#5e6a73",
      h: "#9aaab5",
      d: "#323b42",
      c: "#1f2429",
    },
    rows: [
      "........kk....kk........",
      "......kkoookkoookk......",
      "....kkooyyyyyyoookk.....",
      "...kooykddssssddkyook...",
      "..koykddshhhhhhsddkyok..",
      ".kkokdshhddddddhhsdkokk.",
      ".koykshddccccccddhskyok.",
      "koykshdcffffffffcdhskyok",
      "koykshdcfwffffwfcdhskyok",
      ".koykshdcckkkkccdhskyok.",
      ".kkokshddccssccddhskokk.",
      "..koykshddssssddhskyok..",
      "..koykshdccccccdhskyok..",
      ".kkokshdcbyybyybcdhskokk",
      ".koykshdcbykkbybcdhskyok",
      "koykshddcbbbbbbcddhskyok",
      "koykshddddddddddddhskyok",
      ".koykshhddddddddhhskyok.",
      ".kkokdshhhhhhhhhhsdkokk.",
      "..koykddssssssssddkyok..",
      "...kooykddddddddkyook...",
      "....kkooyyyyyyoookk.....",
      "......kkoookkoookk......",
      "........kk....kk........",
    ],
  },

  // Ice-helmet jailer with spiked frost crown, prison-bar visor, and piercing cyan eyes
  "freeze-warden": {
    palette: {
      k: "#050d17",
      i: "#6ee7ff",
      w: "#e6fcff",
      c: "#2ba4d9",
      b: "#185a8a",
      n: "#0f2e4d",
      s: "#8da7bd",
      d: "#3b5066",
      e: "#00ffff",
      x: "#091829",
    },
    rows: [
      "..k........kk........k..",
      "..kik.....kwwk.....kik..",
      "...kiik..kwiiwk..kiik...",
      "...kciikkwiwwiwkkiick...",
      "....kcciwiiiiiiwicck....",
      "...kbbcciiiiiiiiiccbbk..",
      "..kbbcciiwwwwwwiiccbbk..",
      "..kbbciiwccccccwiicbbk..",
      ".knbbccicxxxxxxxciibbkn.",
      ".knbncicxixixixixcinbnk.",
      ".knbncicxewxixwexcinbnk.",
      ".knbncicxeexixeexcinbnk.",
      ".knbncicxixixixixcinbnk.",
      ".knbncicxsxsxsxsxcinbnk.",
      ".knbncicxsxsxsxsxcinbnk.",
      "..knbncicxsxsxsxcinbnk..",
      "..knbbncicxxxxxxcinbbnk.",
      "...knbbnccddddddccnbbnk.",
      "...kssbbncddddddcnbbssk.",
      "..kssssbbnccccccnbbssssk",
      "..kddddssbbnnnnbbssddddk",
      "..kddddddssbbbbssddddddk",
      "...kddddddddddddddddddk.",
      "....kkkkkkkkkkkkkkkkkk..",
    ],
  },

  // Hooded vampire siphon with glowing magenta eyes and fanged energy core
  "drain-lord": {
    palette: {
      k: "#0c0512",
      p: "#4c1c6e",
      v: "#8232b8",
      l: "#c66eff",
      r: "#ff2e63",
      w: "#ffe6f0",
      f: "#c9c0d4",
      s: "#7d728c",
      d: "#270f3b",
      x: "#13071f",
    },
    rows: [
      "..........kkkk..........",
      ".........kpvvpk.........",
      "........kpvllvpk........",
      ".......kpvvllvvpk.......",
      "......kpvvvppvvvpk......",
      ".....kpvvppppppvvpk.....",
      "....kpvvppddddppvvpk....",
      "...kpvvppdxxxxdppvvpk...",
      "...kpvppdxxxxxxdppvpk...",
      "..kpvppdxxffffxxdppvpk..",
      "..kpvppdxffxxffxdppvpk..",
      "..kpvppdxrwxxwrxdppvpk..",
      "..kpvppdxrrxxrrxdppvpk..",
      "..kpvppdxxffffxxdppvpk..",
      "..kpvppdxxfssfxxdppvpk..",
      "..kpvppdxwxxxxwxdppvpk..",
      "...kpvppdxwrrwxdppvpk...",
      "...kpvvppdxrrxdppvvpk...",
      "..kppvvpppdrrddppvvppk..",
      ".kppvvppdddrrdddppvvppk.",
      ".kppvppddllrrllddppvppk.",
      ".kpppddddllwwllddddpppk.",
      "..kppdddddddddddddppk...",
      "...kkkkkkkkkkkkkkkkkk...",
    ],
  },

  // Glitching crowned jester skull in all 4 suit colours (red, yellow, green, blue)
  "mayhem-king": {
    palette: {
      k: "#09070d",
      r: "#ff4b3e",
      y: "#ffd842",
      g: "#3de07a",
      b: "#38aaff",
      w: "#f8f4e8",
      s: "#b5b0a8",
      d: "#4b4657",
      p: "#d45cff",
      x: "#14101c",
    },
    rows: [
      ".kk......k....k......kk.",
      "krrk....kyk..kyk....kbbk",
      "krrrk..kyyykkyyyk..kbbbk",
      ".krrrkkyywwyywwyykkbbbk.",
      "..krrkkyyyyyyyyyykkbbk..",
      "..kggkkddddddddddkkppk..",
      ".kgggkkwwwwwwwwwwkkpppk.",
      "kgggkkwwwwwwwwwwwwkkpppk",
      "kggkkwwwxxwwwwxxwwwkkppk",
      ".kkkwwwxrrxwwxbbxwwwkkk.",
      "...kwwwxryxwwxbgxwwwk...",
      "...kwwwwxxwwwwxxwwwwk...",
      "..kkwwwwwwxkkxwwwwwwkk..",
      ".kykwwwwwwxkkxwwwwwwkgk.",
      "..kkwwswwwwwwwwwwswwkk..",
      "...kwwwsswwwwwwsswwwk...",
      "....kwwkxwxwxwxwkwwk....",
      "....kwwkxwxwxwxwkwwk....",
      ".....kkwkxkxkxkxwkk.....",
      "....krrkwwwwwwwwkbbk....",
      "...krrrykksssskkgbbbk...",
      "..krrryyykkkkkkgggbbbk..",
      "..krrryyyk....kgggbbbk..",
      "...kkkkkk......kkkkkk...",
    ],
  },

  "null-knight": BOSS_PLACEHOLDER,
  "hour-reaper": BOSS_PLACEHOLDER,
  "gravity-titan": BOSS_PLACEHOLDER,
  "fog-widow": BOSS_PLACEHOLDER,
  "pack-hydra": BOSS_PLACEHOLDER,
};

export function BossPortrait({
  bossId,
  className,
}: {
  readonly bossId: BossId;
  readonly className?: string;
}) {
  const sprite = BOSS_SPRITES[bossId];
  return (
    <PixelSprite
      rows={sprite.rows}
      palette={sprite.palette}
      className={className ? `dm-route-boss-sprite ${className}` : "dm-route-boss-sprite"}
    />
  );
}

/* ── Round Emblems (24x24) for IGNITION (small) & CRITICAL (big) ──────── */

const ROUND_EMBLEM_SPRITES: Readonly<Record<"small" | "big", PixelGrid>> = {
  // IGNITION: Emerald/cyan tactical signal diamond shield
  small: {
    palette: {
      k: "#061214",
      d: "#145746",
      g: "#2ec986",
      l: "#7ff5b8",
      c: "#45e2f5",
      w: "#ebfff8",
      s: "#1c383d",
    },
    rows: [
      "..........kkkk..........",
      ".........kggggk.........",
      "........kggllggk........",
      ".......kgglwwlggk.......",
      "......kgglccccgggk......",
      ".....kgglcwwwwclggk.....",
      "....kgglcwwllwwclggk....",
      "...kgglcwlgggglwclggk...",
      "..kgglcwlgddddglwclggk..",
      ".kgglcwlgdccccdglwclggk.",
      "kgglcwlgdcwwwwcdglwclggk",
      "kgglcwlgdcwwwwcdglwclggk",
      "kddlcwlgdcwwwwcdglwclddk",
      ".kddlcwlgdccccdglwclddk.",
      "..kddlcwlgddddglwclddk..",
      "...kddlcwlgggglwclddk...",
      "....kddlcwwllwwclddk....",
      ".....kddlcwwwwclddk.....",
      "......kddlcccclddk......",
      ".......kddllllldk.......",
      "........kddddddk........",
      ".........kddddk.........",
      "..........kddk..........",
      "...........kk...........",
    ],
  },

  // CRITICAL: High-voltage amber/orange double-chevron warning core
  big: {
    palette: {
      k: "#140904",
      d: "#8c3511",
      o: "#f27829",
      y: "#ffd042",
      l: "#fff09c",
      w: "#fffdf0",
      r: "#ff4733",
    },
    rows: [
      "........kkkkkkkk........",
      "......kkooooooookk......",
      ".....kooyyyyyyyyook.....",
      "....kooyllwwwwllyook....",
      "...kooylooooooooolyok...",
      "..kooyloooddddooolyook..",
      ".kooylooodrrrdooolyoook.",
      ".koylooodrrwwrrdooolyok.",
      "koylooodrwwyywwrdooolyok",
      "koylooodrwyllwyrdooolyok",
      "koylooodrwywwyrdooolyyok",
      "koylooodrrwyywrrdooolyok",
      "kdyloooddrrwwrrddoolydk.",
      "kdylooodddrrrrdddoolydk.",
      ".kdyloooddddddddooolydk.",
      ".kdylooodrrwwrrdooolydk.",
      "..kdylloodrwwrdooolydk..",
      "...kdylooooddddooolydk..",
      "....kdylloooooooolydk...",
      ".....kddyyyyyyyyddk.....",
      "......kkddddddddkk......",
      "........kkddddkk........",
      "..........kddk..........",
      "...........kk...........",
    ],
  },
};

export function RoundEmblem({
  round,
  className,
}: {
  readonly round: "small" | "big";
  readonly className?: string;
}) {
  const sprite = ROUND_EMBLEM_SPRITES[round];
  return (
    <PixelSprite
      rows={sprite.rows}
      palette={sprite.palette}
      className={className ? `dm-route-round-sprite ${className}` : "dm-route-round-sprite"}
    />
  );
}

/* ── 8 Distinct 16x16 Skip Tag Icons ───────────────────────────────────── */

const SKIP_TAG_SPRITES: Readonly<Record<SkipTagId, PixelGrid>> = {
  // Golden coin stack / cash drop
  "cash-drop": {
    palette: {
      k: "#171104",
      d: "#9c660c",
      g: "#f7c73b",
      l: "#fff08a",
      w: "#fffde3",
    },
    rows: [
      "....kkkkkkkk....",
      "...kggllllggk...",
      "..kglwwwwwwlgk..",
      "..kgwggggggwgk..",
      ".kggwgdggdgwggk.",
      ".kggwgdggdgwggk.",
      ".kggwggggggwggk.",
      ".kddgllllllgddk.",
      "..kkddddddddkk..",
      "..kggllllllggk..",
      ".kgglwwwwwwlggk.",
      ".kddggggggggddk.",
      "..kddddddddddk..",
      "...kggggggggk...",
      "....kddddddk....",
      ".....kkkkkk.....",
    ],
  },

  // Electric double-up level surge
  overload: {
    palette: {
      k: "#090f18",
      c: "#45e2f5",
      l: "#b5faff",
      w: "#ffffff",
      b: "#1b6fa8",
      y: "#ffd842",
    },
    rows: [
      ".......kk.......",
      "......kwwk......",
      ".....kwllwk.....",
      "....kwlcclwk....",
      "...kwlcccclwk...",
      "..kwwccccccwwk..",
      "..kkkbbccbbkkk..",
      "......kwwk......",
      ".....kwllwk.....",
      "....kwlyylwk....",
      "...kwlyyyylwk...",
      "..kwwyyyyyywwk..",
      "..kkkbbyybbkkk..",
      ".....kbccbk.....",
      ".....kbbbbk.....",
      "......kkkk......",
    ],
  },

  // Shady contraband core chip
  "black-market": {
    palette: {
      k: "#0d0614",
      p: "#9f4bff",
      l: "#e09eff",
      w: "#fff0ff",
      d: "#3a165e",
      g: "#ffd842",
    },
    rows: [
      "...kk..kk..kk...",
      "...kg..kg..kg...",
      "..kkkkkkkkkkkk..",
      ".kkddddddddddkk.",
      ".kddppppppppddk.",
      "kgdpplllllppddgk",
      "kgdpplwwwlppddgk",
      ".kdpplwppwlppdk.",
      "kgdpplwwwlppddgk",
      "kgdpplllllppddgk",
      ".kddppppppppddk.",
      ".kkddddddddddkk.",
      "..kkkkkkkkkkkk..",
      "...kg..kg..kg...",
      "...kk..kk..kk...",
      "................",
    ],
  },

  // Glowing fanned deck cards with sparkles
  "deck-surge": {
    palette: {
      k: "#080e16",
      w: "#f4fafc",
      c: "#45e2f5",
      p: "#ff66d9",
      y: "#ffe066",
      d: "#274354",
    },
    rows: [
      ".........y......",
      ".....kkkkkkk....",
      "....kwwwwwwwk.y.",
      "..kkkkwwccwwk...",
      ".kwwwwkccccwk...",
      ".kwppwkccccwk...",
      ".kwppwkwwccwk...",
      ".kwwwwkwwwwwk...",
      ".kwppwkdddddky..",
      ".kwwwwkddddddk..",
      ".kddddkddddddk..",
      "..kkkkkddddddk..",
      "....kddddddddk..",
      "..y..kkkkkkkk...",
      "................",
      "................",
    ],
  },

  // Extra hand (+1 bright green card fan / magazine)
  "extra-hand": {
    palette: {
      k: "#07140d",
      g: "#46e07f",
      l: "#a8ffca",
      w: "#f0fff6",
      d: "#186b3a",
    },
    rows: [
      "....kkkkkkkk....",
      "...kggggggggk...",
      "..kggllllllggk..",
      "..kglwwggwwlgk..",
      "..kglggwwgglgk..",
      "..kglgwwwwglgk..",
      "..kglgwwwwglgk..",
      "..kglggwwgglgk..",
      "..kglgggggglgk..",
      "..kggllllllggk..",
      "..kddggggggddk..",
      "..kddddddddddk..",
      "...kddggggddk...",
      "....kddddddk....",
      ".....kkkkkk.....",
      "................",
    ],
  },

  // Quick draw / extra discard swirling arrows
  "extra-discard": {
    palette: {
      k: "#061018",
      b: "#38aaff",
      c: "#8ae8ff",
      w: "#effcff",
      d: "#164e82",
    },
    rows: [
      ".....kkkkkk.....",
      "...kkcccccckk...",
      "..kccwwwwwwcck..",
      ".kccwbbbbbbwcck.",
      ".kcbkdd..ddkwck.",
      "kcck........kwwk",
      "kcbk........kwck",
      "kbbk..kkkk..kbbk",
      "kbbk..kwwk..kbbk",
      "kcbk........kcbk",
      "kwwk........kcck",
      ".kcwkdd..ddkbck.",
      ".kccwbbbbbbwcck.",
      "..kccwwwwwwcck..",
      "...kkcccccckk...",
      ".....kkkkkk.....",
    ],
  },

  // Half-price 50% red/gold coupon tag
  "half-price": {
    palette: {
      k: "#170709",
      r: "#ff4e42",
      d: "#9c1e1a",
      g: "#ffd842",
      w: "#fff9e6",
    },
    rows: [
      "......kkkkkkkk..",
      ".....krrrrrrrrk.",
      "....krgggggggrk.",
      "...krggkwwkgggrk",
      "..krgggkwwkgggrk",
      ".krggggkkkkgggrk",
      "krggwwggggwwggrk",
      "krgwwggggggwwgrk",
      "krggwwggggwwggrk",
      ".krggggwwggggrk.",
      "..krggwwggggrk..",
      "...krggggggdrk..",
      "....krdddddrk...",
      ".....kdddddk....",
      "......kkkkk.....",
      "................",
    ],
  },

  // Boss bounty crimson skull medal
  "boss-bounty": {
    palette: {
      k: "#140609",
      r: "#ff3b4e",
      d: "#821424",
      g: "#ffd242",
      w: "#fff4e6",
      s: "#bdb0a8",
    },
    rows: [
      "....kkkkkkkk....",
      "...kggggggggk...",
      "..kgddddddddgk..",
      ".kgdrrrrrrrrdgk.",
      ".kgdrwwwwwwrdgk.",
      ".kgdrwkwwkwrdgk.",
      ".kgdrwkwwkwrdgk.",
      ".kgdrwwwwwwrdgk.",
      ".kgddwkwkwkddgk.",
      "..kgddwwwwddgk..",
      "..kggddddddggk..",
      "...kggggggggk...",
      "....kggddggk....",
      ".....kggggk.....",
      "......kkkk......",
      "................",
    ],
  },
};

export function SkipTagArt({
  tagId,
  className,
}: {
  readonly tagId: SkipTagId;
  readonly className?: string;
}) {
  const sprite = SKIP_TAG_SPRITES[tagId];
  return (
    <PixelSprite
      rows={sprite.rows}
      palette={sprite.palette}
      className={className ? `dm-route-tag-sprite ${className}` : "dm-route-tag-sprite"}
    />
  );
}
