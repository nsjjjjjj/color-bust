import type {
  CardColor,
  CommunityUnoCard,
  HandRule,
  HandType,
  JokerDefinition,
  JokerId,
  RoundType,
  SkipTagId,
  UnoModuleDefinition,
  UnoModuleId,
} from "./types";

/** Bump whenever scoring, targets, shops, or drops change: old runs then stop ranking. */
export const RULESET_VERSION = 5;

export const STARTING_HAND_SIZE = 8;
export const MAX_PLAY_CARDS = 5;
export const HANDS_PER_ROUND = 4;
export const DISCARDS_PER_ROUND = 3;
export const JOKER_SLOT_LIMIT = 4;
export const UNO_SLOT_LIMIT = 3;
export const UNO_SCORE_CAP = 2.25;

export const ROUND_ORDER: readonly RoundType[] = ["small", "surge", "big", "boss"];

export const ROUND_REWARDS: Readonly<Record<RoundType, number>> = {
  small: 3,
  surge: 4,
  big: 5,
  boss: 8,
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

/** Balatro-inspired smooth exponential target curve for Stage 1-5 (and Endless scaling). */
export const ROUND_TARGETS: Readonly<
  Record<number, Readonly<Record<RoundType, number>>>
> = {
  1: { small: 300, surge: 400, big: 520, boss: 700 },
  2: { small: 1050, surge: 1450, big: 1950, boss: 2600 },
  3: { small: 3200, surge: 4200, big: 5400, boss: 6900 },
  4: { small: 7400, surge: 9400, big: 11800, boss: 14500 },
  5: { small: 16000, surge: 20000, big: 25000, boss: 31500 },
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
  "cash-drop": { id: "cash-drop", name: "결정 보급", description: "코인 10¢를 바로 받습니다.", timing: "즉시" },
  overload: { id: "overload", name: "과부하 훈련", description: "가장 많이 낸 패턴의 레벨이 2 오릅니다.", timing: "즉시" },
  "black-market": { id: "black-market", name: "밀수 코어", description: "무작위 코어 1개를 받습니다. 슬롯이 가득 차면 8¢.", timing: "즉시" },
  "deck-surge": { id: "deck-surge", name: "연료 농축", description: "덱의 무작위 카드 3장이 강화됩니다.", timing: "즉시" },
  "extra-hand": { id: "extra-hand", name: "예비 점화", description: "다음에 플레이하는 라운드에서 점화 +1.", timing: "다음 라운드" },
  "extra-discard": { id: "extra-discard", name: "긴급 배출", description: "다음에 플레이하는 라운드에서 배출 +2.", timing: "다음 라운드" },
  "half-price": { id: "half-price", name: "반값 보급", description: "다음 보급소의 모든 상품이 반값입니다.", timing: "다음 보급소" },
  "boss-bounty": { id: "boss-bounty", name: "현상금", description: "다음 보스를 처치하면 15¢를 추가로 받습니다.", timing: "보스 처치" },
};

export const CASH_DROP_COINS = 10;
export const BLACK_MARKET_FALLBACK_COINS = 8;
export const BOSS_BOUNTY_COINS = 15;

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
    description: "0이 연소하면 온도 +5",
    rarity: "common",
    price: 4,
  },
  redline: {
    id: "redline",
    name: "화염 심장",
    description: "연소한 빨강 카드마다 연료 +12 (최대 +60)",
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
    description: "라운드 첫 점화에 노랑이 연소하면 3코인 획득",
    rarity: "common",
    price: 4,
  },
  "odd-signal": {
    id: "odd-signal",
    name: "외눈 파수꾼",
    description: "연소한 홀수 카드마다 연료 +12 (최대 +60)",
    rarity: "common",
    price: 4,
  },
  "even-signal": {
    id: "even-signal",
    name: "쌍눈 파수꾼",
    description: "연소한 짝수 카드마다 연료 +12 (최대 +60, 0 포함)",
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
    description: "4색이 모두 연소하면 온도 ×2.0",
    rarity: "rare",
    price: 8,
  },
  "combo-compiler": {
    id: "combo-compiler",
    name: "연쇄 톱니마왕",
    description: "서로 다른 패턴 연속 사용마다 온도 배율 +0.25 (최대 ×2.25)",
    rarity: "rare",
    price: 8,
  },
  "hot-swap": {
    id: "hot-swap",
    name: "원소 카멜레온",
    description: "선택한 색 카드가 연소하면 숫자 연료를 두 번 더 계산하고 2장 이상이면 온도 +4",
    rarity: "rare",
    price: 8,
  },
  "null-pointer": {
    id: "null-pointer",
    name: "공허의 눈",
    description: "0이 2장 이상 연소하면 온도 ×2.5",
    rarity: "rare",
    price: 8,
  },
  "pattern-archive": {
    id: "pattern-archive",
    name: "고대 마도서",
    description: "이번 런에서 현재 패턴을 낸 누적 횟수당 온도 +2 (최대 +18)",
    rarity: "uncommon",
    price: 5,
  },
  "discard-furnace": {
    id: "discard-furnace",
    name: "폐기물 포식자",
    description: "이번 런 누적 배출한 카드 2장마다 온도 +1 (최대 +15)",
    rarity: "uncommon",
    price: 6,
  },
  "deck-sculptor": {
    id: "deck-sculptor",
    name: "솎아내는 낫",
    description: "덱이 40장보다 1장 줄어들 때마다 온도 배율 +0.15",
    rarity: "rare",
    price: 8,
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
    description: "라운드 클리어 시 추가 4코인 획득",
    rarity: "common",
    price: 5,
  },
  "flush-dividend": {
    id: "flush-dividend",
    name: "보석 까마귀",
    description: "동색 또는 직렬 계열로 점화하면 3코인 획득",
    rarity: "uncommon",
    price: 6,
  },
  "high-roller": {
    id: "high-roller",
    name: "악마 도박사",
    description: "보유 20¢ 이상 온도 ×1.65 · 40¢ 이상 ×2.1",
    rarity: "rare",
    price: 8,
  },
  "crimson-prism": {
    id: "crimson-prism",
    name: "핏빛 프리즘",
    description: "동색 계열 패턴에 온도 ×2.0",
    rarity: "rare",
    price: 8,
  },
  "straight-reactor": {
    id: "straight-reactor",
    name: "꿰뚫는 창",
    description: "직렬 계열 패턴에 온도 ×1.95",
    rarity: "rare",
    price: 8,
  },
  "overload-forge": {
    id: "overload-forge",
    name: "거인의 대장간",
    description: "덱의 강화 카드 1장마다 온도 배율 +0.2 (최대 ×2.6)",
    rarity: "rare",
    price: 8,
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
    price: 8,
  },
  "shortcut-bridge": {
    id: "shortcut-bridge",
    name: "도깨비 다리",
    description: "직렬 판정 시 숫자 1칸 건너뛰기 허용",
    rarity: "rare",
    price: 8,
  },
  "pocket-baron": {
    id: "pocket-baron",
    name: "그림자 귀족",
    description: "점화 후 손패에 남은 7·8·9 카드마다 연료 +18, 온도 +3",
    rarity: "rare",
    price: 8,
  },
  "ace-of-zeros": {
    id: "ace-of-zeros",
    name: "잠든 특이점",
    description: "점화 후 손패에 남은 0 카드마다 온도 ×1.35 (최대 2장)",
    rarity: "rare",
    price: 9,
  },
};

export const JOKER_IDS = Object.freeze(
  Object.keys(JOKER_CATALOG) as JokerId[],
);

export const UNO_MODULE_CATALOG: Readonly<
  Record<UnoModuleId, UnoModuleDefinition>
> = {
  "color-burst": {
    id: "color-burst",
    name: "원소 폭발",
    description: "연결 색이 2장 이상 연소하면 연료 +24, 온도 +2",
    kind: "positive",
    points: 1,
  },
  "number-echo": {
    id: "number-echo",
    name: "잔향 증폭",
    description: "최고 숫자 연료 2배 추가(최대 +20) 및 온도 +2",
    kind: "positive",
    points: 1,
  },
  "steady-mult": {
    id: "steady-mult",
    name: "안정 가열",
    description: "조건 없이 온도 +4",
    kind: "positive",
    points: 1,
  },
  "low-frequency": {
    id: "low-frequency",
    name: "저온 증폭",
    description: "연소한 0~3 카드마다 연료 +10, 온도 +1",
    kind: "positive",
    points: 1,
  },
  "double-call": {
    id: "double-call",
    name: "이중 연소",
    description: "연결 색 연소 카드마다 연료 +10, 온도 +1",
    kind: "positive",
    points: 2,
  },
  "spectrum-drive": {
    id: "spectrum-drive",
    name: "다원소 구동",
    description: "3색 이상 연소 시 온도 +6, 온도 ×1.25",
    kind: "positive",
    points: 2,
  },
  "precision-boost": {
    id: "precision-boost",
    name: "정밀 연소",
    description: "5장 모두 연소하면 촉매 출력 ×1.55",
    kind: "positive",
    points: 2,
  },
  "last-signal": {
    id: "last-signal",
    name: "최후의 섬광",
    description: "남은 점화 2회 이하일 때 촉매 출력 ×1.65",
    kind: "positive",
    points: 2,
  },
  "off-color-tax": {
    id: "off-color-tax",
    name: "불순물 손실",
    description: "연결하지 않은 색마다 연료 -5 (최대 -20)",
    kind: "negative",
    points: -1,
  },
  "signal-loss": {
    id: "signal-loss",
    name: "연료 손실",
    description: "촉매 연료 -14",
    kind: "negative",
    points: -1,
  },
  "mult-drain": {
    id: "mult-drain",
    name: "열 누출",
    description: "촉매 온도 -2",
    kind: "negative",
    points: -1,
  },
  "narrow-band": {
    id: "narrow-band",
    name: "좁은 배관",
    description: "색상 연결 기본 보너스 상한 연료 +18",
    kind: "negative",
    points: -1,
  },
  "glass-output": {
    id: "glass-output",
    name: "균열 용기",
    description: "촉매 적용 결과 ×0.82",
    kind: "negative",
    points: -2,
  },
  "single-channel": {
    id: "single-channel",
    name: "단일 배관",
    description: "연결 색이 2장 미만이면 긍정 효과 절반만 적용",
    kind: "negative",
    points: -2,
  },
  "weak-start": {
    id: "weak-start",
    name: "약한 불꽃",
    description: "긍정 모듈 추가 연료 35% 감소",
    kind: "negative",
    points: -2,
  },
  "hard-cap": {
    id: "hard-cap",
    name: "압력 제한",
    description: "촉매 출력 상한이 ×2.25에서 ×1.60으로 감소",
    kind: "negative",
    points: -2,
  },
};

export interface StarterModMeta {
  readonly archetype: "색상 집중" | "숫자 · 패턴" | "운영 · 변주";
  readonly headline: string;
  readonly goal: string;
}

const STARTER_ARCHETYPE_POOLS: readonly (readonly JokerId[])[] = [
  ["redline", "blue-buffer", "yellow-ticket"],
  ["green-loop", "zero-day", "odd-signal", "even-signal"],
  ["version-control", "cache-hit", "spare-battery"],
];

export const STARTER_MOD_META: Readonly<Partial<Record<JokerId, StarterModMeta>>> = {
  redline: {
    archetype: "색상 집중",
    headline: "빨강 카드 화력 집중",
    goal: "빨강 카드 비중을 늘려 점화마다 연료를 폭발시키세요.",
  },
  "blue-buffer": {
    archetype: "색상 집중",
    headline: "파랑 2장 이상 안정 화력",
    goal: "파랑 카드를 2장 이상 섞어 안정적으로 연료 +45를 챙기세요.",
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

export const DEFAULT_COMMUNITY_UNO_CARDS: readonly CommunityUnoCard[] = [
  {
    id: "community-first-signal",
    name: "점화의 불씨",
    author: "MELTDOWN",
    version: 1,
    positiveModules: ["color-burst"],
    negativeModules: ["off-color-tax"],
  },
  {
    id: "community-color-overdrive",
    name: "폭주하는 원소",
    author: "MELTDOWN",
    version: 1,
    positiveModules: ["double-call"],
    negativeModules: ["hard-cap"],
  },
  {
    id: "community-precision-glass",
    name: "유리 단검",
    author: "MELTDOWN",
    version: 1,
    positiveModules: ["precision-boost"],
    negativeModules: ["glass-output"],
  },
  {
    id: "community-low-pulse",
    name: "심해의 맥동",
    author: "MELTDOWN",
    version: 1,
    positiveModules: ["low-frequency", "number-echo"],
    negativeModules: ["signal-loss", "off-color-tax"],
  },
  {
    id: "community-prism-surge",
    name: "무지개 폭풍",
    author: "MELTDOWN",
    version: 1,
    positiveModules: ["spectrum-drive"],
    negativeModules: ["single-channel"],
  },
  {
    id: "community-final-spark",
    name: "최후의 섬광",
    author: "MELTDOWN",
    version: 1,
    positiveModules: ["last-signal"],
    negativeModules: ["hard-cap"],
  },
  {
    id: "community-echo-chamber",
    name: "메아리 종",
    author: "MELTDOWN",
    version: 1,
    positiveModules: ["number-echo", "steady-mult"],
    negativeModules: ["narrow-band", "signal-loss"],
  },
  {
    id: "community-crimson-focus",
    name: "응축된 분노",
    author: "MELTDOWN",
    version: 1,
    positiveModules: ["color-burst", "steady-mult"],
    negativeModules: ["weak-start"],
  },
];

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

export function rankChipValue(rank: number): number {
  return rank === 0 ? 10 : rank + 1;
}

/** Round goal before the deck's own factor; screens use `targetFor`. */
export function targetForRound(ante: number, round: RoundType): number {
  const fixed = ROUND_TARGETS[ante];
  if (fixed) return fixed[round];

  const base = ROUND_TARGETS[5][round];
  const scaled = base * 1.85 ** (ante - 5);
  return Math.round(scaled / 50) * 50;
}
