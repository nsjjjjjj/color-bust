import type {
  BossId,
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
export const RULESET_VERSION = 2;

export const STARTING_HAND_SIZE = 8;
export const MAX_PLAY_CARDS = 5;
export const HANDS_PER_ROUND = 4;
export const DISCARDS_PER_ROUND = 3;
export const JOKER_SLOT_LIMIT = 4;
export const UNO_SLOT_LIMIT = 3;
export const UNO_SCORE_CAP = 2.25;
export const SHOP_JOKER_OFFERS = 3;
export const SHOP_HAND_UPGRADE_OFFERS = 1;
export const SHOP_UNO_OFFERS = 1;

export const ROUND_ORDER: readonly RoundType[] = ["small", "big", "boss"];

export const ROUND_REWARDS: Readonly<Record<RoundType, number>> = {
  small: 4,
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
    name: "하이 카드",
    baseChips: 5,
    baseMultiplier: 1,
    chipsPerLevel: 10,
    multiplierPerLevel: 1,
  },
  pair: {
    type: "pair",
    name: "페어",
    baseChips: 10,
    baseMultiplier: 2,
    chipsPerLevel: 15,
    multiplierPerLevel: 1,
  },
  "two-pair": {
    type: "two-pair",
    name: "투 페어",
    baseChips: 20,
    baseMultiplier: 2,
    chipsPerLevel: 20,
    multiplierPerLevel: 2,
  },
  "three-of-a-kind": {
    type: "three-of-a-kind",
    name: "트리플",
    baseChips: 30,
    baseMultiplier: 3,
    chipsPerLevel: 25,
    multiplierPerLevel: 2,
  },
  straight: {
    type: "straight",
    name: "스트레이트",
    baseChips: 45,
    baseMultiplier: 4,
    chipsPerLevel: 30,
    multiplierPerLevel: 3,
  },
  flush: {
    type: "flush",
    name: "플러시",
    baseChips: 50,
    baseMultiplier: 4,
    chipsPerLevel: 25,
    multiplierPerLevel: 2,
  },
  "full-house": {
    type: "full-house",
    name: "풀 하우스",
    baseChips: 55,
    baseMultiplier: 5,
    chipsPerLevel: 35,
    multiplierPerLevel: 3,
  },
  "four-of-a-kind": {
    type: "four-of-a-kind",
    name: "포 카드",
    baseChips: 75,
    baseMultiplier: 7,
    chipsPerLevel: 40,
    multiplierPerLevel: 4,
  },
  "straight-flush": {
    type: "straight-flush",
    name: "스트레이트 플러시",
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
  1: { small: 300, big: 450, boss: 650 },
  2: { small: 1000, big: 1500, boss: 2150 },
  3: { small: 2600, big: 3600, boss: 4800 },
  4: { small: 5000, big: 6800, boss: 8200 },
  5: { small: 9800, big: 13500, boss: 18000 },
};

export type BossDebuffKind =
  | "suit-mute"
  | "repeat-tax"
  | "discard-cut"
  | "base-halve"
  | "final-overclock";

export interface BossDebuffInfo {
  readonly kind: BossDebuffKind;
  readonly bossId: BossId;
  readonly bossName: string;
  readonly title: string;
  readonly description: string;
  readonly counterTip: string;
  readonly mutedColor?: CardColor;
  readonly repeatPenaltyFactor?: number;
  readonly discardDelta?: number;
  readonly halveBaseHype?: boolean;
}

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
  Record<RoundType, { readonly name: string; readonly koreanName: string }>
> = {
  small: { name: "WARM-UP", koreanName: "워밍업" },
  big: { name: "BREAKPOINT", koreanName: "브레이크포인트" },
  boss: { name: "BOSS", koreanName: "보스전" },
};

export type { BossId };

export interface SkipTagDefinition {
  readonly id: SkipTagId;
  readonly name: string;
  readonly description: string;
  /** When the reward resolves, shown as a short label. */
  readonly timing: "즉시" | "다음 라운드" | "다음 상점" | "보스 처치";
}

export const SKIP_TAG_CATALOG: Readonly<Record<SkipTagId, SkipTagDefinition>> = {
  "cash-drop": { id: "cash-drop", name: "캐시 드롭", description: "코인 10¢를 바로 받습니다.", timing: "즉시" },
  overload: { id: "overload", name: "오버로드", description: "가장 많이 낸 패턴의 레벨이 2 오릅니다.", timing: "즉시" },
  "black-market": { id: "black-market", name: "암시장", description: "무작위 MOD 1개를 받습니다. 슬롯이 가득 차면 8¢.", timing: "즉시" },
  "deck-surge": { id: "deck-surge", name: "덱 서지", description: "덱의 무작위 카드 3장이 강화됩니다.", timing: "즉시" },
  "extra-hand": { id: "extra-hand", name: "추가 탄창", description: "다음에 플레이하는 라운드에서 핸드 +1.", timing: "다음 라운드" },
  "extra-discard": { id: "extra-discard", name: "퀵 드로우", description: "다음에 플레이하는 라운드에서 버리기 +2.", timing: "다음 라운드" },
  "half-price": { id: "half-price", name: "반값 쿠폰", description: "다음 상점의 모든 상품이 반값입니다.", timing: "다음 상점" },
  "boss-bounty": { id: "boss-bounty", name: "현상금", description: "다음 보스를 처치하면 15¢를 추가로 받습니다.", timing: "보스 처치" },
};

export const CASH_DROP_COINS = 10;
export const BLACK_MARKET_FALLBACK_COINS = 8;
export const BOSS_BOUNTY_COINS = 15;

const SKIP_TAG_IDS = Object.keys(SKIP_TAG_CATALOG) as SkipTagId[];

/**
 * The reward for skipping a round, fixed by seed so the route screen can show
 * it in advance. The two skippable rounds of a stage never share a reward.
 */
export function skipTagForRound(ante: number, round: RoundType, seed: string): SkipTagId | null {
  if (round === "boss") return null;
  let acc = 2166136261;
  for (const ch of `${seed}:skip:${ante}`) {
    acc = Math.imul(acc ^ ch.charCodeAt(0), 16777619) >>> 0;
  }
  acc = Math.imul(acc ^ (acc >>> 15), 2246822519) >>> 0;
  const first = (acc >>> 8) % SKIP_TAG_IDS.length;
  if (round === "small") return SKIP_TAG_IDS[first];
  const step = 1 + ((acc >>> 16) % (SKIP_TAG_IDS.length - 1));
  return SKIP_TAG_IDS[(first + step) % SKIP_TAG_IDS.length];
}

const BOSS_COLOR_NAMES: Readonly<Record<CardColor, string>> = {
  red: "블레이즈",
  yellow: "볼트",
  green: "베놈",
  blue: "프로스트",
};

function deterministicColorForBoss(ante: number, seed: string): CardColor {
  let acc = ante * 31 + 17;
  for (let i = 0; i < seed.length; i += 1) {
    acc = (acc * 33 + seed.charCodeAt(i)) >>> 0;
  }
  return CARD_COLORS[acc % CARD_COLORS.length];
}

export function bossDebuffForRun(
  ante: number,
  round: RoundType,
  seed: string,
): BossDebuffInfo | null {
  if (round !== "boss") return null;
  const stageSlot = ((Math.max(1, ante) - 1) % 5) + 1;
  if (stageSlot === 1) {
    const mutedColor = deterministicColorForBoss(ante, seed);
    return {
      kind: "suit-mute",
      bossId: "mute-queen",
      bossName: "뮤트 퀸",
      title: `채널 차단 · ${BOSS_COLOR_NAMES[mutedColor]}`,
      description: `${BOSS_COLOR_NAMES[mutedColor]} 카드의 숫자 POWER와 강화 효과가 무력화됩니다. 패턴 구성은 유지됩니다.`,
      counterTip: `${BOSS_COLOR_NAMES[mutedColor]} 외 색상을 강화하거나 상점 덱 개조로 색상을 분산하세요.`,
      mutedColor,
    };
  }
  if (stageSlot === 2) {
    return {
      kind: "repeat-tax",
      bossId: "loop-crusher",
      bossName: "루프 크러셔",
      title: "패턴 중첩 제한",
      description: "이번 라운드에 이미 낸 패턴을 다시 내면 최종 점수가 35% 감소합니다.",
      counterTip: "최소 2~3종류의 서로 다른 패턴을 번갈아 낼 수 있게 손패를 설계하세요.",
      repeatPenaltyFactor: 0.65,
    };
  }
  if (stageSlot === 3) {
    return {
      kind: "discard-cut",
      bossId: "freeze-warden",
      bossName: "프리즈 워든",
      title: "버리기 동결",
      description: "라운드 시작 시 버리기 횟수가 1회 감소합니다.",
      counterTip: "버리기 의존도를 줄이고 페어·투페어처럼 안정적인 패턴 레벨을 올려두세요.",
      discardDelta: -1,
    };
  }
  if (stageSlot === 4) {
    return {
      kind: "base-halve",
      bossId: "drain-lord",
      bossName: "드레인 로드",
      title: "신호 감쇠",
      description: "모든 패턴의 기본 HYPE가 절반(올림)으로 줄어듭니다. MOD와 강화로 보완하세요.",
      counterTip: "기본 배수가 절반이 되니 +HYPE MOD나 증폭/오버클럭 카드를 확보하세요.",
      halveBaseHype: true,
    };
  }
  const mutedColor = deterministicColorForBoss(ante + 2, seed);
  return {
    kind: "final-overclock",
    bossId: "mayhem-king",
    bossName: "메이헴 킹",
    title: `MAYHEM 간섭 · ${BOSS_COLOR_NAMES[mutedColor]}`,
    description: `${BOSS_COLOR_NAMES[mutedColor]} 카드 무력화 + 같은 패턴 반복 시 점수 25% 감소.`,
    counterTip: `${BOSS_COLOR_NAMES[mutedColor]} 비중을 줄이고 매 핸드 다른 패턴과 메이헴 카드로 돌파하세요.`,
    mutedColor,
    repeatPenaltyFactor: 0.75,
  };
}

export const JOKER_CATALOG: Readonly<Record<JokerId, JokerDefinition>> = {
  "zero-day": {
    id: "zero-day",
    name: "제로 데이",
    description: "득점 카드에 0이 있으면 +5 HYPE",
    rarity: "common",
    price: 4,
  },
  redline: {
    id: "redline",
    name: "레드라인",
    description: "득점한 빨강 카드마다 +12 POWER (최대 +60)",
    rarity: "common",
    price: 4,
  },
  "blue-buffer": {
    id: "blue-buffer",
    name: "블루 버퍼",
    description: "파랑 카드가 2장 이상 득점하면 +45 POWER",
    rarity: "common",
    price: 4,
  },
  "green-loop": {
    id: "green-loop",
    name: "그린 루프",
    description: "같은 숫자가 2장 이상 득점하면 +40 POWER",
    rarity: "common",
    price: 4,
  },
  "yellow-ticket": {
    id: "yellow-ticket",
    name: "옐로 티켓",
    description: "라운드 첫 핸드에 노랑 득점 카드가 있으면 3코인 획득",
    rarity: "common",
    price: 4,
  },
  "odd-signal": {
    id: "odd-signal",
    name: "홀수 신호",
    description: "득점한 홀수 카드마다 +12 POWER (최대 +60)",
    rarity: "common",
    price: 4,
  },
  "even-signal": {
    id: "even-signal",
    name: "짝수 신호",
    description: "득점한 짝수 카드마다 +12 POWER (최대 +60, 0 포함)",
    rarity: "common",
    price: 4,
  },
  "cache-hit": {
    id: "cache-hit",
    name: "캐시 히트",
    description: "이번 라운드에 이미 사용한 패턴이라면 +5 HYPE",
    rarity: "common",
    price: 4,
  },
  "splash-mode": {
    id: "splash-mode",
    name: "스플래시 모드",
    description: "제출한 모든 카드의 숫자 POWER를 계산",
    rarity: "uncommon",
    price: 6,
  },
  "spectrum-analyzer": {
    id: "spectrum-analyzer",
    name: "스펙트럼 분석기",
    description: "득점 카드에 4색이 모두 있으면 +50 POWER, +5 HYPE",
    rarity: "uncommon",
    price: 6,
  },
  "monochrome-monitor": {
    id: "monochrome-monitor",
    name: "단색 모니터",
    description: "플러시 계열 패턴에 +60 POWER, +5 HYPE",
    rarity: "uncommon",
    price: 6,
  },
  "sequence-accelerator": {
    id: "sequence-accelerator",
    name: "시퀀스 가속기",
    description: "스트레이트 계열 패턴에 +9 HYPE",
    rarity: "uncommon",
    price: 6,
  },
  "full-stack": {
    id: "full-stack",
    name: "풀 스택",
    description: "풀 하우스에 +120 POWER, +4 HYPE",
    rarity: "uncommon",
    price: 6,
  },
  "spare-battery": {
    id: "spare-battery",
    name: "예비 배터리",
    description: "남은 버리기마다 +30 POWER (최대 +90)",
    rarity: "uncommon",
    price: 6,
  },
  "last-commit": {
    id: "last-commit",
    name: "라스트 커밋",
    description: "마지막 핸드에 +12 HYPE",
    rarity: "uncommon",
    price: 6,
  },
  "version-control": {
    id: "version-control",
    name: "버전 관리",
    description: "직전 핸드와 다른 패턴이면 +60 POWER",
    rarity: "uncommon",
    price: 6,
  },
  "cmyk-core": {
    id: "cmyk-core",
    name: "CMYK 코어",
    description: "득점 카드에 4색이 모두 있으면 MAYHEM ×2.0",
    rarity: "rare",
    price: 8,
  },
  "combo-compiler": {
    id: "combo-compiler",
    name: "콤보 컴파일러",
    description: "서로 다른 패턴 연속 사용마다 MAYHEM +×0.25 (최대 ×2.25)",
    rarity: "rare",
    price: 8,
  },
  "hot-swap": {
    id: "hot-swap",
    name: "핫 스왑",
    description: "선택한 색 득점 카드의 숫자 POWER를 두 번 더 계산하고 2장 이상이면 +4 HYPE",
    rarity: "rare",
    price: 8,
  },
  "null-pointer": {
    id: "null-pointer",
    name: "널 포인터",
    description: "0이 2장 이상 득점하면 MAYHEM ×2.5",
    rarity: "rare",
    price: 8,
  },
  "pattern-archive": {
    id: "pattern-archive",
    name: "패턴 아카이브",
    description: "이번 런에서 현재 패턴을 낸 누적 횟수당 +3 HYPE",
    rarity: "common",
    price: 5,
  },
  "discard-furnace": {
    id: "discard-furnace",
    name: "버리기 용광로",
    description: "이번 런 누적 버린 카드 2장마다 +1 HYPE (최대 +24)",
    rarity: "uncommon",
    price: 6,
  },
  "deck-sculptor": {
    id: "deck-sculptor",
    name: "덱 조각가",
    description: "덱이 40장보다 1장 줄어들 때마다 MAYHEM +×0.15",
    rarity: "rare",
    price: 8,
  },
  "growth-ledger": {
    id: "growth-ledger",
    name: "복리 원장",
    description: "클리어한 라운드마다 +22 POWER, +2 HYPE",
    rarity: "uncommon",
    price: 6,
  },
  "gold-bullion": {
    id: "gold-bullion",
    name: "골드 불리온",
    description: "보유한 1¢마다 +4 POWER",
    rarity: "uncommon",
    price: 6,
  },
  "mint-press": {
    id: "mint-press",
    name: "조폐 프레스",
    description: "라운드 클리어 시 추가 4코인 획득",
    rarity: "common",
    price: 5,
  },
  "flush-dividend": {
    id: "flush-dividend",
    name: "플러시 배당",
    description: "플러시 또는 스트레이트 계열 제출 시 3코인 획득",
    rarity: "uncommon",
    price: 6,
  },
  "high-roller": {
    id: "high-roller",
    name: "하이 롤러",
    description: "보유 20¢ 이상 MAYHEM ×1.65 · 40¢ 이상 ×2.1",
    rarity: "rare",
    price: 8,
  },
  "crimson-prism": {
    id: "crimson-prism",
    name: "크림슨 프리즘",
    description: "플러시 계열 패턴에 MAYHEM ×1.85",
    rarity: "rare",
    price: 8,
  },
  "straight-reactor": {
    id: "straight-reactor",
    name: "스트레이트 리액터",
    description: "스트레이트 계열 패턴에 MAYHEM ×1.95",
    rarity: "rare",
    price: 8,
  },
  "overload-forge": {
    id: "overload-forge",
    name: "오버로드 대장간",
    description: "덱의 강화 카드 1장마다 MAYHEM +×0.2 (최대 ×2.6)",
    rarity: "rare",
    price: 8,
  },
  "minimalist-blade": {
    id: "minimalist-blade",
    name: "미니멀 블레이드",
    description: "3장 이하로 제출하면 MAYHEM ×1.6",
    rarity: "uncommon",
    price: 7,
  },
  "chromatic-lens": {
    id: "chromatic-lens",
    name: "색채 융합 렌즈",
    description: "빨강·노랑 / 파랑·초록을 같은 색으로 판정 (플러시 확장)",
    rarity: "rare",
    price: 8,
  },
  "shortcut-bridge": {
    id: "shortcut-bridge",
    name: "숏컷 브릿지",
    description: "스트레이트 판정 시 숫자 1칸 건너뛰기 허용",
    rarity: "rare",
    price: 8,
  },
  "pocket-baron": {
    id: "pocket-baron",
    name: "포켓 바론",
    description: "제출 후 손패에 남은 7·8·9 카드마다 +18 POWER, +3 HYPE",
    rarity: "rare",
    price: 8,
  },
  "ace-of-zeros": {
    id: "ace-of-zeros",
    name: "제로 싱귤래리티",
    description: "제출 후 손패에 남은 0 카드마다 MAYHEM ×1.35 (최대 2장)",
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
    name: "컬러 버스트",
    description: "연결 색이 2장 이상 득점하면 +24 POWER, +2 HYPE",
    kind: "positive",
    points: 1,
  },
  "number-echo": {
    id: "number-echo",
    name: "넘버 에코",
    description: "최고 숫자 POWER 2배 추가(최대 +20) 및 +2 HYPE",
    kind: "positive",
    points: 1,
  },
  "steady-mult": {
    id: "steady-mult",
    name: "스테디 멀트",
    description: "조건 없이 +4 HYPE",
    kind: "positive",
    points: 1,
  },
  "low-frequency": {
    id: "low-frequency",
    name: "저주파 증폭",
    description: "득점한 0~3 카드마다 +10 POWER, +1 HYPE",
    kind: "positive",
    points: 1,
  },
  "double-call": {
    id: "double-call",
    name: "더블 콜",
    description: "연결 색 득점 카드마다 +10 POWER, +1 HYPE",
    kind: "positive",
    points: 2,
  },
  "spectrum-drive": {
    id: "spectrum-drive",
    name: "스펙트럼 드라이브",
    description: "3색 이상 득점 시 +6 HYPE, ×1.25 MAYHEM",
    kind: "positive",
    points: 2,
  },
  "precision-boost": {
    id: "precision-boost",
    name: "프리시전 부스트",
    description: "5장 모두 득점하면 메이헴 점수 ×1.55",
    kind: "positive",
    points: 2,
  },
  "last-signal": {
    id: "last-signal",
    name: "라스트 시그널",
    description: "남은 핸드 2회 이하일 때 메이헴 점수 ×1.65",
    kind: "positive",
    points: 2,
  },
  "off-color-tax": {
    id: "off-color-tax",
    name: "오프 컬러 세금",
    description: "연결하지 않은 색마다 -5 POWER (최대 -20)",
    kind: "negative",
    points: -1,
  },
  "signal-loss": {
    id: "signal-loss",
    name: "신호 손실",
    description: "메이헴 POWER -14",
    kind: "negative",
    points: -1,
  },
  "mult-drain": {
    id: "mult-drain",
    name: "배수 누수",
    description: "메이헴 HYPE -2",
    kind: "negative",
    points: -1,
  },
  "narrow-band": {
    id: "narrow-band",
    name: "협대역",
    description: "색상 연결 기본 보너스 상한 +18 POWER",
    kind: "negative",
    points: -1,
  },
  "glass-output": {
    id: "glass-output",
    name: "글래스 출력",
    description: "메이헴 적용 결과 ×0.82",
    kind: "negative",
    points: -2,
  },
  "single-channel": {
    id: "single-channel",
    name: "싱글 채널",
    description: "연결 색이 2장 미만이면 긍정 효과 절반만 적용",
    kind: "negative",
    points: -2,
  },
  "weak-start": {
    id: "weak-start",
    name: "약한 출력",
    description: "긍정 모듈 추가 POWER 35% 감소",
    kind: "negative",
    points: -2,
  },
  "hard-cap": {
    id: "hard-cap",
    name: "하드 캡",
    description: "메이헴 점수 상한이 ×2.25에서 ×1.60으로 감소",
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
    goal: "빨강 카드 비중을 늘려 매 핸드 POWER를 폭발시키세요.",
  },
  "blue-buffer": {
    archetype: "색상 집중",
    headline: "파랑 2장 이상 안정 화력",
    goal: "파랑 카드를 2장 이상 섞어 안정적으로 +45 POWER를 챙기세요.",
  },
  "yellow-ticket": {
    archetype: "색상 집중",
    headline: "노랑 첫 핸드 경제 빌드",
    goal: "매 라운드 첫 핸드에 노랑 카드를 내 코인을 빠르게 불리세요.",
  },
  "green-loop": {
    archetype: "숫자 · 패턴",
    headline: "같은 숫자 집중 빌드",
    goal: "페어·트리플·풀하우스 위주로 덱을 압축해 +40 POWER를 반복하세요.",
  },
  "zero-day": {
    archetype: "숫자 · 패턴",
    headline: "0 카드 HYPE 폭주",
    goal: "0 카드를 복제·강화해 매 핸드 +5 HYPE 배수를 쌓으세요.",
  },
  "odd-signal": {
    archetype: "숫자 · 패턴",
    headline: "홀수 덱 개조 빌드",
    goal: "짝수를 정리하고 홀수 숫자 중심으로 높은 POWER를 노리세요.",
  },
  "even-signal": {
    archetype: "숫자 · 패턴",
    headline: "짝수·0 연쇄 빌드",
    goal: "0과 짝수 카드로 덱을 정렬해 안정적으로 점수를 끌어올리세요.",
  },
  "version-control": {
    archetype: "운영 · 변주",
    headline: "매번 다른 패턴 사용",
    goal: "직전과 다른 족보를 번갈아 내며 +60 POWER 보너스를 챙기세요.",
  },
  "cache-hit": {
    archetype: "운영 · 변주",
    headline: "주력 패턴 반복 연타",
    goal: "한 가지 주력 패턴을 레벨업하고 반복 사용해 +5 HYPE를 얻으세요.",
  },
  "spare-battery": {
    archetype: "운영 · 변주",
    headline: "버리기 보존 POWER",
    goal: "버리기를 아끼며 최대 +90 POWER를 유지하는 묵직한 운영을 해보세요.",
  },
};

/** Deterministically drafts 3 distinct build-defining Starter MODs (one per archetype). */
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
    name: "첫 번째 신호",
    author: "DECK MAYHEM",
    version: 1,
    positiveModules: ["color-burst"],
    negativeModules: ["off-color-tax"],
  },
  {
    id: "community-color-overdrive",
    name: "컬러 오버드라이브",
    author: "DECK MAYHEM",
    version: 1,
    positiveModules: ["double-call"],
    negativeModules: ["hard-cap"],
  },
  {
    id: "community-precision-glass",
    name: "정밀 유리",
    author: "DECK MAYHEM",
    version: 1,
    positiveModules: ["precision-boost"],
    negativeModules: ["glass-output"],
  },
  {
    id: "community-low-pulse",
    name: "저주파 펄스",
    author: "DECK MAYHEM",
    version: 1,
    positiveModules: ["low-frequency", "number-echo"],
    negativeModules: ["signal-loss", "off-color-tax"],
  },
  {
    id: "community-prism-surge",
    name: "프리즘 서지",
    author: "DECK MAYHEM",
    version: 1,
    positiveModules: ["spectrum-drive"],
    negativeModules: ["single-channel"],
  },
  {
    id: "community-final-spark",
    name: "라스트 스파크",
    author: "DECK MAYHEM",
    version: 1,
    positiveModules: ["last-signal"],
    negativeModules: ["hard-cap"],
  },
  {
    id: "community-echo-chamber",
    name: "에코 챔버",
    author: "DECK MAYHEM",
    version: 1,
    positiveModules: ["number-echo", "steady-mult"],
    negativeModules: ["narrow-band", "signal-loss"],
  },
  {
    id: "community-crimson-focus",
    name: "집중 송신",
    author: "DECK MAYHEM",
    version: 1,
    positiveModules: ["color-burst", "steady-mult"],
    negativeModules: ["weak-start"],
  },
];

export function rankChipValue(rank: number): number {
  return rank === 0 ? 10 : rank + 1;
}

export function targetForRound(ante: number, round: RoundType): number {
  const fixed = ROUND_TARGETS[ante];
  if (fixed) return fixed[round];

  const base = ROUND_TARGETS[5][round];
  const scaled = base * 1.85 ** (ante - 5);
  return Math.round(scaled / 50) * 50;
}
