import type {
  CardColor,
  CardRarity,
  HandRule,
  HandType,
  JokerDefinition,
  JokerId,
  RoundType,
  SkipTagId,
} from "./types";

/** Bump whenever scoring, targets, shops, or drops change: old runs then stop ranking. */
export const RULESET_VERSION = 16;

export const RARITIES: readonly CardRarity[] = ["common", "uncommon", "rare", "legendary"];

/** One table for every shelf: how often a rarity turns up in 100 offers. */
export const RARITY_INFO: Readonly<
  Record<CardRarity, { readonly name: string; readonly weight: number; readonly catalystPrice: number }>
> = {
  common: { name: "일반", weight: 56, catalystPrice: 3 },
  uncommon: { name: "희귀", weight: 31, catalystPrice: 4 },
  rare: { name: "에픽", weight: 11, catalystPrice: 6 },
  legendary: { name: "전설", weight: 2, catalystPrice: 9 },
};

export const STARTING_HAND_SIZE = 8;
export const MAX_PLAY_CARDS = 5;
export const HANDS_PER_ROUND = 4;
export const JOKER_SLOT_LIMIT = 4;

export const ROUND_ORDER: readonly RoundType[] = ["small", "surge", "big", "boss"];

export const ROUND_REWARDS: Readonly<Record<RoundType, number>> = {
  small: 3,
  surge: 3,
  big: 3,
  boss: 5,
};

export const CARD_COLORS: readonly CardColor[] = [
  "red",
  "blue",
  "green",
  "yellow",
];

export const HAND_RULES: Readonly<Record<HandType, HandRule>> = {
  "high-card": {
    type: "high-card",
    name: "단핵",
    recipe: "가장 높은 1장",
    baseChips: 5,
    baseMultiplier: 1,
    chipsPerLevel: 10,
    multiplierPerLevel: 1,
  },
  pair: {
    type: "pair",
    name: "쌍핵",
    recipe: "같은 숫자 2장",
    baseChips: 10,
    baseMultiplier: 2,
    chipsPerLevel: 15,
    multiplierPerLevel: 1,
  },
  "two-pair": {
    type: "two-pair",
    name: "이중 쌍핵",
    recipe: "같은 숫자 2장씩 2쌍",
    baseChips: 20,
    baseMultiplier: 2,
    chipsPerLevel: 20,
    multiplierPerLevel: 1,
  },
  "three-of-a-kind": {
    type: "three-of-a-kind",
    name: "삼핵",
    recipe: "같은 숫자 3장",
    baseChips: 30,
    baseMultiplier: 3,
    chipsPerLevel: 25,
    multiplierPerLevel: 2,
  },
  straight: {
    type: "straight",
    name: "직렬",
    recipe: "이어지는 숫자 5장",
    baseChips: 45,
    baseMultiplier: 4,
    chipsPerLevel: 30,
    multiplierPerLevel: 3,
  },
  flush: {
    type: "flush",
    name: "동색",
    recipe: "같은 원소 5장",
    baseChips: 60,
    baseMultiplier: 5,
    chipsPerLevel: 30,
    multiplierPerLevel: 3,
  },
  "full-house": {
    type: "full-house",
    name: "융합",
    recipe: "같은 숫자 3장 + 2장",
    baseChips: 55,
    baseMultiplier: 5,
    chipsPerLevel: 35,
    multiplierPerLevel: 3,
  },
  "four-of-a-kind": {
    type: "four-of-a-kind",
    name: "사핵",
    recipe: "같은 숫자 4장",
    baseChips: 75,
    baseMultiplier: 7,
    chipsPerLevel: 40,
    multiplierPerLevel: 4,
  },
  "straight-flush": {
    type: "straight-flush",
    name: "동색 직렬",
    recipe: "같은 원소로 이어지는 5장",
    baseChips: 120,
    baseMultiplier: 9,
    chipsPerLevel: 55,
    multiplierPerLevel: 5,
  },
};

/** Smooth exponential target curve for Stage 1-5 (and Endless scaling). */
export const ROUND_TARGETS: Readonly<
  Record<number, Readonly<Record<RoundType, number>>>
> = {
  1: { small: 300, surge: 420, big: 560, boss: 800 },
  2: { small: 1200, surge: 1700, big: 2300, boss: 3200 },
  3: { small: 4000, surge: 5400, big: 7000, boss: 9500 },
  4: { small: 9500, surge: 11500, big: 14000, boss: 17500 },
  5: { small: 23000, surge: 29000, big: 37000, boss: 48000 },
};

/** The four signal suits. Every screen reads its display name from here. */
export const SUIT_INFO: Readonly<
  Record<CardColor, { readonly name: string; readonly code: string; readonly colorName: string }>
> = {
  red: { name: "블레이즈", code: "BLAZE", colorName: "빨강" },
  yellow: { name: "볼트", code: "VOLT", colorName: "노랑" },
  green: { name: "베놈", code: "VENOM", colorName: "초록" },
  blue: { name: "프로스트", code: "FROST", colorName: "파랑" },
};

export const ROUND_INFO: Readonly<
  Record<RoundType, { readonly name: string }>
> = {
  small: { name: "예열" },
  surge: { name: "승압" },
  big: { name: "임계" },
  boss: { name: "보스" },
};

export interface SkipTagDefinition {
  readonly id: SkipTagId;
  readonly name: string;
  readonly description: string;
  /** When the reward resolves, shown as a short label. */
  readonly timing: "즉시" | "다음 라운드" | "다음 보급소" | "보스 처치";
}

export const SKIP_TAG_CATALOG: Readonly<Record<SkipTagId, SkipTagDefinition>> = {
  "cash-drop": { id: "cash-drop", name: "결정 보급", description: "코인 7¢를 바로 받습니다.", timing: "즉시" },
  overload: { id: "overload", name: "과부하 훈련", description: "가장 많이 낸 패턴의 레벨이 2 오릅니다.", timing: "즉시" },
  "black-market": { id: "black-market", name: "밀수 코어", description: "무작위 코어 1개를 받습니다. 슬롯이 가득 차면 5¢.", timing: "즉시" },
  "deck-surge": { id: "deck-surge", name: "연료 농축", description: "덱의 무작위 카드 3장이 강화됩니다.", timing: "즉시" },
  "extra-hand": { id: "extra-hand", name: "예비 점화", description: "다음에 플레이하는 라운드에서 점화 +1.", timing: "다음 라운드" },
  "extra-discard": { id: "extra-discard", name: "긴급 배출", description: "다음에 플레이하는 라운드에서 배출 +2.", timing: "다음 라운드" },
  "half-price": { id: "half-price", name: "반값 보급", description: "다음 보급소의 모든 상품이 반값입니다.", timing: "다음 보급소" },
  "boss-bounty": { id: "boss-bounty", name: "현상금", description: "다음 보스를 처치하면 10¢를 추가로 받습니다.", timing: "보스 처치" },
};

export const CASH_DROP_COINS = 7;
export const BLACK_MARKET_FALLBACK_COINS = 5;
export const BOSS_BOUNTY_COINS = 10;

const SKIP_TAG_IDS = Object.keys(SKIP_TAG_CATALOG) as SkipTagId[];

/**
 * The reward for skipping a round, fixed by seed so the route screen can show
 * it in advance. The skippable rounds of a stage never share a reward.
 */
export function skipTagForRound(ante: number, round: RoundType, seed: string): SkipTagId | null {
  if (round === "boss") return null;
  let acc = 2166136261;
  for (const ch of `${seed}:skip:${ante}`) {
    acc = Math.imul(acc ^ ch.charCodeAt(0), 16777619) >>> 0;
  }
  acc = Math.imul(acc ^ (acc >>> 15), 2246822519) >>> 0;
  const left = [...SKIP_TAG_IDS];
  for (const earlier of ROUND_ORDER) {
    const [tag] = left.splice((acc >>> 8) % left.length, 1);
    if (earlier === round) return tag;
    acc = Math.imul(acc ^ (acc >>> 13), 3266489909) >>> 0;
  }
  return null;
}

export const JOKER_CATALOG: Readonly<Record<JokerId, JokerDefinition>> = {
  "zero-day": {
    id: "zero-day",
    name: "영점의 불씨",
    description: "0이 연소할 때마다 온도 +5",
    rarity: "common",
    price: 4,
  },
  redline: {
    id: "redline",
    name: "화염 심장",
    description: "빨강 카드가 연소할 때마다 연료 +12",
    rarity: "common",
    price: 4,
  },
  "blue-buffer": {
    id: "blue-buffer",
    name: "빙하 거북",
    description: "파랑 카드가 2장 이상 연소하면 연료 +45",
    rarity: "common",
    price: 4,
  },
  "green-loop": {
    id: "green-loop",
    name: "쌍두 독사",
    description: "같은 숫자가 2장 이상 연소하면 연료 +40",
    rarity: "common",
    price: 4,
  },
  "yellow-ticket": {
    id: "yellow-ticket",
    name: "벼락부자",
    description: "라운드 첫 점화에 노랑이 연소하면 2코인 획득",
    rarity: "common",
    price: 4,
  },
  "odd-signal": {
    id: "odd-signal",
    name: "외눈 파수꾼",
    description: "홀수 카드가 연소할 때마다 연료 +12",
    rarity: "common",
    price: 4,
  },
  "even-signal": {
    id: "even-signal",
    name: "쌍눈 파수꾼",
    description: "짝수 카드가 연소할 때마다 연료 +12 (0 포함)",
    rarity: "common",
    price: 4,
  },
  "cache-hit": {
    id: "cache-hit",
    name: "메아리 박쥐",
    description: "이번 라운드에 이미 사용한 패턴이라면 온도 +5",
    rarity: "common",
    price: 4,
  },
  "splash-mode": {
    id: "splash-mode",
    name: "대해일",
    description: "낸 카드 모두의 숫자 연료를 계산",
    rarity: "uncommon",
    price: 6,
  },
  "spectrum-analyzer": {
    id: "spectrum-analyzer",
    name: "사원소 정령",
    description: "4색이 모두 연소하면 연료 +50, 온도 +5",
    rarity: "uncommon",
    price: 6,
  },
  "monochrome-monitor": {
    id: "monochrome-monitor",
    name: "순혈의 깃발",
    description: "동색 계열 패턴에 연료 +80, 온도 +8",
    rarity: "uncommon",
    price: 6,
  },
  "sequence-accelerator": {
    id: "sequence-accelerator",
    name: "질주하는 전차",
    description: "직렬 계열 패턴에 온도 +9",
    rarity: "uncommon",
    price: 6,
  },
  "full-stack": {
    id: "full-stack",
    name: "철벽 요새",
    description: "융합에 연료 +150, 온도 +8",
    rarity: "uncommon",
    price: 6,
  },
  "spare-battery": {
    id: "spare-battery",
    name: "비축 두더지",
    description: "남은 배출마다 연료 +30 (최대 +90)",
    rarity: "uncommon",
    price: 6,
  },
  "last-commit": {
    id: "last-commit",
    name: "최후의 포효",
    description: "마지막 점화에 온도 +12",
    rarity: "uncommon",
    price: 6,
  },
  "version-control": {
    id: "version-control",
    name: "변덕쟁이 여우",
    description: "직전 점화와 다른 패턴이면 연료 +60",
    rarity: "uncommon",
    price: 6,
  },
  "cmyk-core": {
    id: "cmyk-core",
    name: "사원소 왕관",
    description: "4색이 모두 연소하면 온도 ×2.5",
    rarity: "legendary",
    price: 15,
  },
  "combo-compiler": {
    id: "combo-compiler",
    name: "연쇄 톱니마왕",
    description: "서로 다른 패턴 연속 사용마다 온도 배율 +0.25 (최대 ×2.25)",
    rarity: "rare",
    price: 9,
  },
  "hot-swap": {
    id: "hot-swap",
    name: "원소 카멜레온",
    description: "선택한 색 카드가 연소할 때마다 숫자 연료를 두 번 더 계산하고 2장 이상이면 온도 +4",
    rarity: "rare",
    price: 9,
  },
  "null-pointer": {
    id: "null-pointer",
    name: "공허의 눈",
    description: "0이 2장 이상 연소하면 온도 ×3.0",
    rarity: "legendary",
    price: 15,
  },
  "pattern-archive": {
    id: "pattern-archive",
    name: "고대 마도서",
    description: "이번 런에서 현재 패턴을 낸 누적 횟수당 온도 +2 (최대 +14)",
    rarity: "uncommon",
    price: 5,
  },
  "discard-furnace": {
    id: "discard-furnace",
    name: "폐기물 포식자",
    description: "이번 런 누적 배출한 카드 3장마다 온도 +1 (최대 +12)",
    rarity: "uncommon",
    price: 6,
  },
  "deck-sculptor": {
    id: "deck-sculptor",
    name: "솎아내는 낫",
    description: "덱이 40장보다 1장 줄어들 때마다 온도 배율 +0.15",
    rarity: "rare",
    price: 9,
  },
  "growth-ledger": {
    id: "growth-ledger",
    name: "자라나는 수정",
    description: "클리어한 라운드마다 연료 +12",
    rarity: "uncommon",
    price: 6,
  },
  "gold-bullion": {
    id: "gold-bullion",
    name: "황금 골렘",
    description: "보유한 1¢마다 연료 +4",
    rarity: "uncommon",
    price: 6,
  },
  "mint-press": {
    id: "mint-press",
    name: "금화 두꺼비",
    description: "라운드 클리어 시 추가 3코인 획득",
    rarity: "common",
    price: 5,
  },
  "flush-dividend": {
    id: "flush-dividend",
    name: "보석 까마귀",
    description: "동색 또는 직렬 계열로 점화하면 2코인 획득",
    rarity: "uncommon",
    price: 6,
  },
  "high-roller": {
    id: "high-roller",
    name: "악마 도박사",
    description: "보유 15¢ 이상 온도 ×1.8 · 30¢ 이상 ×2.5",
    rarity: "legendary",
    price: 15,
  },
  "crimson-prism": {
    id: "crimson-prism",
    name: "핏빛 프리즘",
    description: "동색 계열 패턴에 온도 ×2.0",
    rarity: "rare",
    price: 9,
  },
  "straight-reactor": {
    id: "straight-reactor",
    name: "꿰뚫는 창",
    description: "직렬 계열 패턴에 온도 ×1.95",
    rarity: "rare",
    price: 9,
  },
  "overload-forge": {
    id: "overload-forge",
    name: "거인의 대장간",
    description: "덱의 강화 카드 1장마다 온도 배율 +0.25 (최대 ×3.0)",
    rarity: "legendary",
    price: 15,
  },
  "minimalist-blade": {
    id: "minimalist-blade",
    name: "일섬의 검",
    description: "3장 이하로 점화하면 온도 ×1.6",
    rarity: "uncommon",
    price: 7,
  },
  "chromatic-lens": {
    id: "chromatic-lens",
    name: "혼색 연금술사",
    description: "빨강·노랑 / 파랑·초록을 같은 색으로 판정 (동색 확장)",
    rarity: "rare",
    price: 9,
  },
  "shortcut-bridge": {
    id: "shortcut-bridge",
    name: "도깨비 다리",
    description: "직렬 판정 시 숫자 1칸 건너뛰기 허용",
    rarity: "rare",
    price: 9,
  },
  "pocket-baron": {
    id: "pocket-baron",
    name: "그림자 귀족",
    description: "점화 후 손패에 남은 7·8·9 카드마다 연료 +18, 온도 +3",
    rarity: "rare",
    price: 9,
  },
  "ace-of-zeros": {
    id: "ace-of-zeros",
    name: "잠든 특이점",
    description: "점화 후 손패에 남은 0 카드마다 온도 ×1.5 (최대 2장)",
    rarity: "legendary",
    price: 15,
  },
  "spark-hound": {
    id: "spark-hound",
    name: "번개 사냥개",
    description: "원소 반응 1번마다 연료 +15",
    rarity: "common",
    price: 4,
  },
  "coin-chemist": {
    id: "coin-chemist",
    name: "연금술 상인",
    description: "3연쇄 이상이면 +2¢",
    rarity: "common",
    price: 5,
  },
  "acid-snail": {
    id: "acid-snail",
    name: "산성 달팽이",
    description: "산성 전류가 일어나면 온도 +4, 배출 회복에 제한이 없음",
    rarity: "common",
    price: 5,
  },
  "chain-spider": {
    id: "chain-spider",
    name: "연쇄 거미",
    description: "연쇄 1마다 온도 +1 (최대 +10)",
    rarity: "uncommon",
    price: 6,
  },
  "thunder-bull": {
    id: "thunder-bull",
    name: "과부하 황소",
    description: "과부하가 일어나면 온도 ×1.5",
    rarity: "uncommon",
    price: 6,
  },
  "plague-rat": {
    id: "plague-rat",
    name: "역병 쥐",
    description: "맹독 폭발의 독이 3배로 쌓임",
    rarity: "uncommon",
    price: 6,
  },
  "kettle-genie": {
    id: "kettle-genie",
    name: "주전자 정령",
    description: "증기 폭풍이 카드를 1장 더 뽑고, 점화 후 손에 남은 카드마다 연료 +10",
    rarity: "uncommon",
    price: 6,
  },
  "storm-eel": {
    id: "storm-eel",
    name: "폭풍 장어",
    description: "연쇄 번개를 연쇄 5번으로 계산",
    rarity: "uncommon",
    price: 6,
  },
  "crystal-hedgehog": {
    id: "crystal-hedgehog",
    name: "수정 고슴도치",
    description: "테이블에 굳은 원소마다 온도 +4",
    rarity: "uncommon",
    price: 6,
  },
  "reaction-glutton": {
    id: "reaction-glutton",
    name: "반응 먹보",
    description: "원소 반응이 일어날 때마다 이 코어의 연료가 2씩 계속 커짐 (최대 +160)",
    rarity: "uncommon",
    price: 6,
  },
  "coat-smith": {
    id: "coat-smith",
    name: "도금 장인",
    description: "덱의 코팅 카드마다 연료 +20 (최대 +160)",
    rarity: "uncommon",
    price: 6,
  },
  "catalyst-ghost": {
    id: "catalyst-ghost",
    name: "촉매 유령",
    description: "이번 런에 쓴 촉매마다 온도 +2 (최대 +16)",
    rarity: "uncommon",
    price: 6,
  },
  "still-monk": {
    id: "still-monk",
    name: "고요한 수도승",
    description: "원소 반응이 없는 점화에 온도 ×1.5",
    rarity: "uncommon",
    price: 7,
  },
  "ash-golem": {
    id: "ash-golem",
    name: "잿더미 골렘",
    description: "남은 원소와 반응할 때마다 온도 ×1.25 (최대 3번)",
    rarity: "rare",
    price: 9,
  },
  "chain-dragon": {
    id: "chain-dragon",
    name: "연쇄 용",
    description: "5연쇄 이상이면 온도 ×2.5",
    rarity: "legendary",
    price: 15,
  },
  "prism-moth": {
    id: "prism-moth",
    name: "만화경 나비",
    description: "이번 라운드에 일으킨 반응 종류마다 온도 배율 +0.2 (최대 ×2.2)",
    rarity: "rare",
    price: 9,
  },
  "wax-fairy": {
    id: "wax-fairy",
    name: "밀랍 요정",
    description: "코팅한 카드가 연소할 때마다 온도 ×1.25 (최대 3번)",
    rarity: "rare",
    price: 9,
  },
  "echo-bell": {
    id: "echo-bell",
    name: "메아리 종",
    description: "가장 먼저 연소한 카드를 두 번 더 연소",
    rarity: "uncommon",
    price: 7,
  },
  "imp-stoker": {
    id: "imp-stoker",
    name: "꼬마 화부",
    description: "0·1·2·3 카드가 연소하면 한 번 더 연소",
    rarity: "uncommon",
    price: 7,
  },
  "twin-piston": {
    id: "twin-piston",
    name: "쌍발 피스톤",
    description: "원소 반응을 일으킨 카드를 한 번 더 연소",
    rarity: "rare",
    price: 9,
  },
  "last-train": {
    id: "last-train",
    name: "막차 기관사",
    description: "라운드의 마지막 점화에 모든 카드를 한 번 더 연소",
    rarity: "rare",
    price: 9,
  },
  "gilt-parrot": {
    id: "gilt-parrot",
    name: "도금 앵무",
    description: "강화하거나 코팅한 카드를 한 번 더 연소",
    rarity: "uncommon",
    price: 7,
  },
  "ember-fox": {
    id: "ember-fox",
    name: "불씨 여우",
    description: "빨강 카드가 연소할 때마다 온도 ×1.15",
    rarity: "rare",
    price: 9,
  },
  "tide-drummer": {
    id: "tide-drummer",
    name: "물결 북꾼",
    description: "파랑 카드가 연소할 때마다 온도 +1, 다음은 +2, 그다음부터 +3",
    rarity: "common",
    price: 4,
  },
  "moss-giant": {
    id: "moss-giant",
    name: "이끼 거인",
    description: "초록 카드가 연소할 때마다 온도 +2",
    rarity: "common",
    price: 4,
  },
  "storm-cat": {
    id: "storm-cat",
    name: "번개 고양이",
    description: "노랑 카드가 연소할 때마다 이번 점화에서 그때까지 연소한 횟수당 연료 +4",
    rarity: "uncommon",
    price: 6,
  },
  "lucky-seven": {
    id: "lucky-seven",
    name: "행운의 세븐",
    description: "7 카드가 연소할 때마다 온도 +7",
    rarity: "uncommon",
    price: 6,
  },
  "mirror-cog": {
    id: "mirror-cog",
    name: "거울 톱니",
    description: "바로 오른쪽 코어의 효과를 한 번 더 발동",
    rarity: "legendary",
    price: 15,
  },
  maestro: {
    id: "maestro",
    name: "증기 지휘자",
    description: "다른 코어가 발동할 때마다 온도 +1 (최대 +20)",
    rarity: "rare",
    price: 9,
  },
  ringleader: {
    id: "ringleader",
    name: "골목대장",
    description: "보유한 일반 등급 코어마다 온도 ×1.25",
    rarity: "rare",
    price: 9,
  },
  "scrap-shark": {
    id: "scrap-shark",
    name: "고철 상어",
    description: "다른 코어를 팔 때마다 이 코어의 온도가 3씩 계속 커짐 (최대 +30)",
    rarity: "uncommon",
    price: 6,
  },
  "perpetual-engine": {
    id: "perpetual-engine",
    name: "영구 기관",
    description: "4연쇄 이상으로 점화할 때마다 이 코어의 온도 배율이 0.1씩 계속 커짐 (최대 ×3)",
    rarity: "rare",
    price: 9,
  },
  "venom-brewer": {
    id: "venom-brewer",
    name: "독 양조가",
    description: "이번 라운드에 쌓인 독 10마다 온도 +2 (최대 +16)",
    rarity: "uncommon",
    price: 6,
  },
  "night-owl": {
    id: "night-owl",
    name: "야경꾼 부엉이",
    description: "손에 들고 있을 때의 효과를 한 번 더 계산 (코어·코팅)",
    rarity: "uncommon",
    price: 6,
  },
  "ash-collector": {
    id: "ash-collector",
    name: "재 수집가",
    description: "덱에서 카드가 사라질 때마다 이 코어의 온도 배율이 0.25씩 계속 커짐 (최대 ×4)",
    rarity: "rare",
    price: 9,
  },
  "cell-vat": {
    id: "cell-vat",
    name: "배양조",
    description: "덱에 카드가 더해질 때마다 이 코어의 온도 배율이 0.1씩 계속 커짐 (최대 ×3)",
    rarity: "uncommon",
    price: 7,
  },
  "medicine-rack": {
    id: "medicine-rack",
    name: "촉매 약장",
    description: "라운드를 시작할 때 무작위 촉매 1개 획득 (빈 슬롯 필요)",
    rarity: "uncommon",
    price: 6,
  },
  "distiller": {
    id: "distiller",
    name: "번개 증류기",
    description: "라운드마다 처음 5연쇄 이상을 내면 무작위 촉매 1개 획득 (빈 슬롯 필요)",
    rarity: "uncommon",
    price: 6,
  },
  "eternal-flask": {
    id: "eternal-flask",
    name: "영원의 플라스크",
    description: "촉매를 써도 1/3 확률로 사라지지 않음",
    rarity: "legendary",
    price: 15,
  },
  "catalyst-scholar": {
    id: "catalyst-scholar",
    name: "촉매 학자",
    description: "촉매를 쓸 때마다 이 코어의 온도 배율이 0.1씩 계속 커짐 (최대 ×3)",
    rarity: "rare",
    price: 9,
  },
  "frost-emperor": {
    id: "frost-emperor",
    name: "서리 황제",
    description: "점화 후 손패에 남은 파랑 카드마다 온도 ×1.2",
    rarity: "rare",
    price: 9,
  },
  "jackpot-gauge": {
    id: "jackpot-gauge",
    name: "잭팟 계기",
    description: "노랑 카드가 연소할 때마다 1/3 확률로 온도 ×1.5",
    rarity: "uncommon",
    price: 7,
  },
  "loaded-gear": {
    id: "loaded-gear",
    name: "기울어진 톱니",
    description: "모든 확률이 2배",
    rarity: "uncommon",
    price: 6,
  },
  "demolition-hammer": {
    id: "demolition-hammer",
    name: "해체 망치",
    description: "라운드 첫 점화에 카드를 1장만 내면 그 카드를 덱에서 없애고 +2¢",
    rarity: "uncommon",
    price: 6,
  },
  "cell-doubler": {
    id: "cell-doubler",
    name: "분열 세포",
    description: "라운드 첫 점화에 카드를 1장만 내면 그 카드를 복제해 덱과 손패에 추가",
    rarity: "rare",
    price: 9,
  },
  "twin-mirror": {
    id: "twin-mirror",
    name: "쌍둥이 거울",
    description: "맨 왼쪽 코어의 효과를 한 번 더 발동",
    rarity: "legendary",
    price: 15,
  },
  "critical-break": {
    id: "critical-break",
    name: "임계 돌파",
    description: "라운드를 첫 점화로 끝낼 때마다 이 코어의 온도 배율이 0.25씩 계속 커짐 (최대 ×4)",
    rarity: "rare",
    price: 9,
  },
  "cracked-boiler": {
    id: "cracked-boiler",
    name: "금 간 보일러",
    description: "온도 ×2.5 · 라운드를 끝낼 때마다 1/6 확률로 터져서 사라짐",
    rarity: "uncommon",
    price: 6,
  },
  "pattern-professor": {
    id: "pattern-professor",
    name: "패턴 교수",
    description: "점화할 때마다 1/4 확률로 그 패턴의 레벨 +1",
    rarity: "rare",
    price: 9,
  },
};

export const JOKER_IDS = Object.freeze(
  Object.keys(JOKER_CATALOG) as JokerId[],
);

export interface StarterModMeta {
  readonly archetype: "색상 집중" | "숫자 · 패턴" | "운영 · 변주";
  readonly headline: string;
  readonly goal: string;
}

const STARTER_ARCHETYPE_POOLS: readonly (readonly JokerId[])[] = [
  ["redline", "tide-drummer", "moss-giant", "yellow-ticket"],
  ["green-loop", "zero-day", "odd-signal", "even-signal"],
  ["version-control", "cache-hit", "spark-hound", "spare-battery"],
];

export const STARTER_MOD_META: Readonly<Partial<Record<JokerId, StarterModMeta>>> = {
  redline: {
    archetype: "색상 집중",
    headline: "빨강 카드 화력 집중",
    goal: "빨강 카드를 늘리고, 카드를 한 번 더 태우는 코어를 찾아보세요.",
  },
  "tide-drummer": {
    archetype: "색상 집중",
    headline: "파랑이 이어질수록 커지는 온도",
    goal: "파랑 카드를 여러 장 내고, 카드를 한 번 더 태우는 코어를 찾아보세요.",
  },
  "moss-giant": {
    archetype: "색상 집중",
    headline: "초록 카드마다 온도 상승",
    goal: "초록 카드를 모으고, 카드를 한 번 더 태우는 코어를 찾아보세요.",
  },
  "yellow-ticket": {
    archetype: "색상 집중",
    headline: "노랑 첫 점화 경제 빌드",
    goal: "매 라운드 첫 점화에 노랑 카드를 내 코인을 빠르게 불리세요.",
  },
  "green-loop": {
    archetype: "숫자 · 패턴",
    headline: "같은 숫자 집중 빌드",
    goal: "쌍핵·삼핵·융합 위주로 덱을 압축해 연료 +40을 반복하세요.",
  },
  "zero-day": {
    archetype: "숫자 · 패턴",
    headline: "0 카드 온도 폭주",
    goal: "0 카드를 복제·강화해 매 점화 온도 +5를 쌓으세요.",
  },
  "odd-signal": {
    archetype: "숫자 · 패턴",
    headline: "홀수 덱 개조 빌드",
    goal: "짝수를 정리하고 홀수 숫자 중심으로 높은 연료를 노리세요.",
  },
  "even-signal": {
    archetype: "숫자 · 패턴",
    headline: "짝수·0 연쇄 빌드",
    goal: "0과 짝수 카드로 덱을 정렬해 안정적으로 출력을 끌어올리세요.",
  },
  "version-control": {
    archetype: "운영 · 변주",
    headline: "매번 다른 패턴 사용",
    goal: "직전과 다른 패턴을 번갈아 내며 연료 +60 보너스를 챙기세요.",
  },
  "spark-hound": {
    archetype: "운영 · 변주",
    headline: "원소 반응 연타",
    goal: "서로 다른 원소를 나란히 놓아 반응마다 연료 +15를 챙기세요.",
  },
  "cache-hit": {
    archetype: "운영 · 변주",
    headline: "주력 패턴 반복 연타",
    goal: "한 가지 주력 패턴을 레벨업하고 반복 사용해 온도 +5를 얻으세요.",
  },
  "spare-battery": {
    archetype: "운영 · 변주",
    headline: "배출 보존 운영",
    goal: "배출을 아끼며 연료 +90을 유지하는 묵직한 운영을 해보세요.",
  },
};

/** Deterministically drafts 3 distinct build-defining Starter core (one per archetype). */
export function pickStarterModChoices(seed: string): readonly JokerId[] {
  let acc = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    acc ^= seed.charCodeAt(i);
    acc = Math.imul(acc, 16777619) >>> 0;
  }
  return STARTER_ARCHETYPE_POOLS.map((pool, poolIndex) => {
    acc = (Math.imul(acc ^ (poolIndex * 97 + 13), 1664525) + 1013904223) >>> 0;
    return pool[acc % pool.length];
  });
}

/** The round after this one, and whether it opens a new stage. */
export function roundAfter(round: RoundType): { readonly round: RoundType; readonly newStage: boolean } {
  const next = ROUND_ORDER.indexOf(round) + 1;
  return next < ROUND_ORDER.length
    ? { round: ROUND_ORDER[next], newStage: false }
    : { round: ROUND_ORDER[0], newStage: true };
}

export function roundsUntilBoss(round: RoundType): number {
  return ROUND_ORDER.length - 1 - ROUND_ORDER.indexOf(round);
}

/** Fuel of a number card: its own number, and 10 for the 0. */
export function rankChipValue(rank: number): number {
  return rank === 0 ? 10 : rank;
}

/** Round goal before the deck's own factor; screens use `targetFor`. */
export function targetForRound(ante: number, round: RoundType): number {
  const fixed = ROUND_TARGETS[ante];
  if (fixed) return fixed[round];

  const base = ROUND_TARGETS[5][round];
  const scaled = base * 1.85 ** (ante - 5);
  return Math.round(scaled / 50) * 50;
}
