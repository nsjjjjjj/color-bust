"use client";

import type { BossId, RoundType, SkipTagId } from "../../lib/game/types";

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

/* ── 10 Menacing 24x24 Boss Portraits ──────────────────────────────────── */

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

  // Faceless insulated knight, dark steel-blue helm, glowing indigo visor slit, broken wire plume
  "null-knight": {
    palette: {
      k: "#080b14",
      d: "#182236",
      s: "#2b3e61",
      m: "#4c6794",
      h: "#89a8d6",
      v: "#7d8cff",
      w: "#e4e8ff",
      b: "#3c47a3",
      r: "#1f2430",
      c: "#d17a3a",
      y: "#ffe666",
    },
    rows: [
      "............kkk....k....",
      "...........kccck..kyk...",
      "..........kcdcckkkywk...",
      ".........kcdkkcck.kyk...",
      "......kkkkkkkkkkk..k....",
      ".....khhhhhmmmmmmk......",
      "....khhmmmmmmmmssdk.....",
      "....khmssssssssssdk.....",
      "...khmssddmmmmddssmk....",
      "...kmsdkkkkkkkkkkdsmk...",
      "...kmsdkbvvwwwwvvkdmk...",
      "...kmsdkbbvvvvvvbbkdmk..",
      "...kmsdkkkkkkkkkkdsmk...",
      "...kmssddmskksmddssmk...",
      "....kmssddmkkmmddsmk....",
      "....kdmssddkkddssmdk....",
      ".....kddssddddssddk.....",
      ".....kddkddddddkddk.....",
      "...kkrrdkkkkkkkkdkrrkk..",
      "..krrddssrrrrrrssddrrrk.",
      ".krrddssrrrrrrrrssddrrrk",
      ".kddddkrrrrrrrrrrkdddddk",
      ".kddddrrrrrrrrrrrrdddddk",
      "..kkkkkkkkkkkkkkkkkkkkk.",
    ],
  },

  // Hooded reaper whose face is a brass clock dial with two hands
  "hour-reaper": {
    palette: {
      k: "#0c0907",
      x: "#1a1414",
      c: "#2d2428",
      p: "#4a3c42",
      l: "#735f68",
      b: "#8c5f22",
      g: "#d19738",
      f: "#ffd98a",
      w: "#fff6db",
      r: "#c43329",
      s: "#aebbc7",
    },
    rows: [
      "....kkkkk..kkkkkkkk.....",
      "..kkssssskkplllllppk....",
      ".ksswwwwskpplllllpppk...",
      "kssskkkkkppccccccccppk..",
      "kssk...kppccbbbbbbccppk.",
      "ksk...kppcbggggggggbcppk",
      ".k....kpcbgfwwwwwwfgbcpk",
      ".....kpcbgfwffkkffwfgbpk",
      ".....kpcbgffffkkffffgbpk",
      "....kppcbgffffkkffffgbpk",
      "....kpcbgfkfffkkfffkfgpk",
      "....kpcbgfffffrkffffgbpk",
      "....kpcbgffffffkkfffgbpk",
      "....kpcbgfffffffkkffgbpk",
      "....kppcbgffffffffffgbpk",
      ".....kpcbgfggfkkfggfgbpk",
      ".....kppcbbggggggggbbcpk",
      "....kppccbbbbbbbbbbbbcpk",
      "...kppcccxxkbbbbbbkxxcpk",
      "..kppcccxxxxkkkkkkxxxxpk",
      ".kppcccpcccccccccccccppk",
      ".kpccccpcccccppppcccccpk",
      "..kppccccccccccccccccpk.",
      "...kkkkkkkkkkkkkkkkkkk..",
    ],
  },

  // Massive violet stone head with a black hole forehead eye and orbiting rock chips
  "gravity-titan": {
    palette: {
      k: "#080510",
      d: "#271d3d",
      s: "#463569",
      m: "#6e569c",
      h: "#a48cd4",
      v: "#c08cff",
      w: "#f6ecff",
      p: "#7a3be0",
      x: "#140d24",
      o: "#523d7a",
    },
    rows: [
      ".kk.....kkkkkkkk.....kk.",
      "kvok..kkhhhhhhhhkk..kovk",
      "kok..khhmmmmmmmmhhk..kok",
      ".k..khmmsvvvvvvsmmhk..k.",
      "....khmsvwwwwwwvsmhk....",
      "...khmmsvwkkkkwvsmmhk...",
      "...khmsvkxxxxxxkvsmhk...",
      "kk.khmsvkxxxxxxkvsmhk.kk",
      "kvk.kmsvwkkkkkkwvsmk.kvk",
      "kok.kmssvwwwwwwvssmk.kok",
      ".k..kmmssdvvvvdssmmk..k.",
      "....kmmssddppddssmmk....",
      "...kmmssddxxxxddssmmk...",
      "...kmmssxddmmddxssmmk...",
      "...kdmmssddddddssmmmk...",
      "kk..kdmmssppppkssmmk..kk",
      "kvk.kddmmssddssmmddk.kvk",
      ".kk..kddmmssssmmddk..kk.",
      ".....kddmmxppmxmddk.....",
      ".....kddmmxxxxmmddk.....",
      "......kddmmmmmmddk......",
      "......kddddddddddk......",
      ".......kddddddddk.......",
      "........kkkkkkkk........",
    ],
  },

  // Pale veiled spider woman, several small eyes, mist at the bottom
  "fog-widow": {
    palette: {
      k: "#091212",
      x: "#122020",
      p: "#23383a",
      d: "#3b5755",
      s: "#668782",
      m: "#9ebdb6",
      f: "#d6e6df",
      w: "#f3faf7",
      e: "#63ffd0",
      c: "#24ad90",
    },
    rows: [
      "..k.......kkkk.......k..",
      ".kpk....kkwwwwkk....kpk.",
      "kpk....kwwffffwwk....kpk",
      "kpkk..kwffmmmmffwk..kkpk",
      ".kppkkwffmmssmmffwkkppk.",
      "..kppkwfmmssssmmfwkppk..",
      "..kkkwfmxxxxxxxxmfwkkk..",
      ".kmmkwfxexexxexexfwkmmk.",
      ".kffkwfxxxxxxxxxxfwkffk.",
      "kffmkwfxxexxxxexxfwkmffk",
      "kfmsswfmxxxxxxxxmfwssmfk",
      "kfmskwffmffffffmffwksmfk",
      "kmsskwffmffddffmffwkssmk",
      "kmsskwffmffffffmffwkssmk",
      ".ksskwffmmffffmmffwkssk.",
      ".ksskwffmmssssmmffwkssk.",
      ".kddkwffmmdssddmffwkddk.",
      "..kdkwffmddddddmffwkdk..",
      ".kffkmffmddffddmffmkffk.",
      "kfffmffmmffmmffmmffmfffk",
      "kmmffmmffffmmffffmmffmmk",
      ".kssmm..kffmmffk..mmssk.",
      "..kdd....ksmmsk....ddk..",
      "..........k..k..........",
    ],
  },

  // Three green snake heads with open jaws
  "pack-hydra": {
    palette: {
      k: "#071206",
      d: "#18421b",
      g: "#2f7a2c",
      l: "#6ec435",
      h: "#b6f24a",
      y: "#fff066",
      r: "#cc2936",
      m: "#6e111b",
      w: "#f7fff0",
      u: "#99bd5e",
    },
    rows: [
      "........kkkkkkkk........",
      ".......khhllllhhk.......",
      "......khllggggllhk......",
      "..kkk.klgykggkyglk.kkk..",
      ".khhhkklgggggggglkkhhhk.",
      "khlgglkdkwrrrrwkdkgglhhk",
      "kgygglkdkrmmmmrmkdkggygk",
      "kgggglkdkwrrrrwkdkgggggk",
      "kwrrmgk.kddggddk.kgmrrwk",
      "kmmrrgk..kduudk..kgrrmmk",
      "kwrmdgk..kdgudk..kgdmrwk",
      ".kddggk..kduudk..kggddk.",
      "..kdguk..kdgudk..kugdk..",
      "..kdggkk.kduudk.kkggdk..",
      "...kdgugkkdgudkkgugdk...",
      "...kddgggkduudkgggddk...",
      "....kddgggdggdgggddk....",
      "....kdddggggggggdddk....",
      ".....kddgguugguugdk.....",
      ".....kdddggggggdddk.....",
      "......kddguugguudk......",
      "......kddddddddddk......",
      ".......kddddddddk.......",
      "........kkkkkkkk........",
    ],
  },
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

/* ── Round emblems (24x24) ──────── */

const ROUND_EMBLEM_SPRITES: Readonly<Record<Exclude<RoundType, "boss">, PixelGrid>> = {
  // Emerald/cyan tactical signal diamond shield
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

  // Violet pressure gauge with rising chevrons
  surge: {
    palette: { k: "#0d0818", d: "#4a2c8f", p: "#8a5cf0", l: "#e3d2ff", n: "#1b1236", c: "#5fd4ff", w: "#f3fbff" },
    rows: [
      "..........kkkk..........",
      ".......kkkkppkkkk.......",
      ".....kkppppplppppkk.....",
      "....kkplpppppppplpkk....",
      "...kkpppkkknnkkkpppkk...",
      "..kkpppknnnnnnnnkpddkk..",
      "..kpppknnnnwwnnnnkdddk..",
      ".kplpknnnnwccwnnnnkdldk.",
      ".kppknnnnwcnncwnnnnkddk.",
      ".kppknnnwcnnnncwnnnkddk.",
      "kkppknnwcnnnnnncwnnkddkk",
      "kplpnnwcnnnccnnncwnndddk",
      "kpppnncnnncddcnnncnndldk",
      "kkppknnnncdnndcnnnnkddkk",
      ".kppknnncdnnnndcnnnkddk.",
      ".kppknncdnnnnnndcnnkddk.",
      ".kplpkcdnnnnnnnndckdldk.",
      "..kpppdnnnnnnnnnnddddk..",
      "..kkpddknnnnnnnnkdddkk..",
      "...kkdddkkknnkkkdddkk...",
      "....kkddddddddddddkk....",
      ".....kkddddddddddkk.....",
      ".......kkkkddkkkk.......",
      "..........kkkk..........",
    ],
  },

  // High-voltage amber/orange double-chevron warning core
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
  readonly round: Exclude<RoundType, "boss">;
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
