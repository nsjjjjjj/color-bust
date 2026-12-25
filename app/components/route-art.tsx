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
      aria-hidden="true"
      className={className}
    >
      {rects.map((rect, index) => (
        <rect
          key={index}
          x={rect.x}
          y={rect.y}
          width={rect.w + 0.05}
          height={1.05}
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
      k: "#261c4a",
      g: "#f2c144",
      l: "#fff09c",
      a: "#a36522",
      r: "#ff3b4e",
      d: "#932236",
      m: "#fff3df",
      s: "#f0cca8",
      v: "#ad7578",
      p: "#65365b",
      w: "#ffffff",
      x: "#592d56",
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
      k: "#261c4a",
      b: "#9b5f38",
      o: "#c98536",
      y: "#ffcf56",
      f: "#ff5c26",
      w: "#fff6c2",
      s: "#6f81c2",
      h: "#a9c4ec",
      d: "#4f5096",
      c: "#413c7c",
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
      k: "#261c4a",
      i: "#6ee7ff",
      w: "#fcfdff",
      c: "#2ba4d9",
      b: "#255e9a",
      n: "#21487e",
      s: "#a4bfe9",
      d: "#5c64aa",
      e: "#00ffff",
      x: "#382f6c",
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
      k: "#261c4a",
      p: "#632c8d",
      v: "#8232b8",
      l: "#c66eff",
      r: "#ff2e63",
      w: "#fffaf1",
      f: "#cbdff8",
      s: "#7b93d1",
      d: "#502576",
      x: "#261c4a",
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
      k: "#261c4a",
      r: "#ff4b3e",
      y: "#ffd842",
      g: "#3de07a",
      b: "#38aaff",
      w: "#fffcf8",
      s: "#f1ceab",
      d: "#5a61a7",
      p: "#d45cff",
      x: "#261c4a",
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
      k: "#261c4a",
      d: "#3f3a7a",
      s: "#425687",
      m: "#586d9e",
      h: "#a6c2ea",
      v: "#7d8cff",
      w: "#f1f8ff",
      b: "#3c47a3",
      r: "#413c7d",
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
      k: "#261c4a",
      x: "#261c4a",
      c: "#68385c",
      p: "#864e68",
      l: "#b0787a",
      b: "#9b612f",
      g: "#d19738",
      f: "#ffd98a",
      w: "#fffdfa",
      r: "#c43329",
      s: "#bdd5f4",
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
      k: "#261c4a",
      d: "#413c7d",
      s: "#604c8b",
      m: "#6d7fc0",
      h: "#9eb9e5",
      v: "#c08cff",
      w: "#f8fbff",
      p: "#7a3be0",
      x: "#362d69",
      o: "#664f93",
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
      k: "#261c4a",
      x: "#261c4a",
      p: "#4a4a8e",
      d: "#5d66ac",
      s: "#7f98d3",
      m: "#b6d0f2",
      f: "#e9f3ff",
      w: "#fdfeff",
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
      k: "#261c4a",
      d: "#4a498d",
      g: "#3c934d",
      l: "#6ec435",
      h: "#b6f24a",
      y: "#fff066",
      r: "#cc2936",
      m: "#8d1f2b",
      w: "#ffffff",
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
      k: "#261c4a",
      d: "#26837a",
      g: "#2ec986",
      l: "#7ff5b8",
      c: "#45e2f5",
      w: "#fefeff",
      s: "#49488c",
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
    palette: { k: "#261c4a", d: "#57399c", p: "#8a5cf0", l: "#e5f1ff", n: "#3a3270", c: "#5fd4ff", w: "#ffffff" },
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
      k: "#261c4a",
      d: "#9b351e",
      o: "#f27829",
      y: "#ffd042",
      l: "#fff09c",
      w: "#ffffff",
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
      k: "#261c4a",
      d: "#a26018",
      g: "#f7c73b",
      l: "#fff08a",
      w: "#ffffff",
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
      k: "#261c4a",
      c: "#45e2f5",
      l: "#eef6ff",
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
      k: "#261c4a",
      p: "#9f4bff",
      l: "#e09eff",
      w: "#fcfdff",
      d: "#552886",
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
      k: "#261c4a",
      w: "#fefeff",
      c: "#45e2f5",
      p: "#ff66d9",
      y: "#ffe066",
      d: "#426382",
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
      k: "#261c4a",
      g: "#46e07f",
      l: "#a8ffca",
      w: "#ffffff",
      d: "#288c64",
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
      k: "#261c4a",
      b: "#38aaff",
      c: "#8ae8ff",
      w: "#fefeff",
      d: "#235596",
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
      k: "#261c4a",
      r: "#ff4e42",
      d: "#a22a26",
      g: "#ffd842",
      w: "#fffffe",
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
      k: "#261c4a",
      r: "#ff3b4e",
      d: "#962132",
      g: "#ffd242",
      w: "#fffdfa",
      s: "#f2d0ae",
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
