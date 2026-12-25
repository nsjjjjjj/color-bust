import { CARD_COLORS, MAX_PLAY_CARDS, SUIT_INFO } from "./constants";
import { hashSeed, shuffle } from "./rng";
import type { BossId, CardColor, GameCard, HandType, RoundType, RunState } from "./types";

/** Standard runs end when this many bosses have fallen. */
export const BOSSES_TO_WIN = 5;

export interface BossDebuffInfo {
  readonly bossId: BossId;
  readonly bossName: string;
  readonly title: string;
  readonly description: string;
  readonly counterTip: string;
  readonly mutedColor?: CardColor;
  /** Cards from this number up are muted. */
  readonly mutedFromRank?: number;
  readonly repeatPenaltyFactor?: number;
  /** Applies to the first hand of the round. */
  readonly firstHandFactor?: number;
  /** Applies unless five cards take part in the pattern; loose cards do not count. */
  readonly shortHandFactor?: number;
  readonly discardDelta?: number;
  readonly handDelta?: number;
  readonly halveBaseHype?: boolean;
  readonly blocksReactions?: boolean;
}

interface BossDefinition {
  /** Harsh rules wait until a run can answer them. */
  readonly minStage: number;
  readonly build: (color: CardColor) => Omit<BossDebuffInfo, "bossId">;
}

const BOSSES: Readonly<Record<BossId, BossDefinition>> = {
  "mute-queen": {
    minStage: 1,
    build: (color) => ({
      bossName: "실드 퀸",
      title: `원소 차폐 · ${SUIT_INFO[color].name}`,
      description: `${SUIT_INFO[color].name} 카드 무력화`,
      counterTip: `${SUIT_INFO[color].name} 외 색상을 강화하거나 덱 개조로 색상을 분산하세요.`,
      mutedColor: color,
    }),
  },
  "loop-crusher": {
    minStage: 1,
    build: () => ({
      bossName: "루프 크러셔",
      title: "반복 반응 억제",
      description: "이미 낸 패턴을 다시 내면 출력 -35%",
      counterTip: "서로 다른 패턴 2~3종류를 번갈아 낼 수 있게 손패를 설계하세요.",
      repeatPenaltyFactor: 0.65,
    }),
  },
  "freeze-warden": {
    minStage: 1,
    build: () => ({
      bossName: "프리즈 워든",
      title: "배출 동결",
      description: "배출 -1",
      counterTip: "쌍핵·이중 쌍핵처럼 안정적인 패턴 레벨을 올려두세요.",
      discardDelta: -1,
    }),
  },
  "drain-lord": {
    minStage: 2,
    build: () => ({
      bossName: "드레인 로드",
      title: "노심 흡수",
      description: "패턴의 기본 온도 절반",
      counterTip: "온도를 올리는 코어나 과열·임계 카드를 확보하세요.",
      halveBaseHype: true,
    }),
  },
  "mayhem-king": {
    minStage: 3,
    build: (color) => ({
      bossName: "멜트다운 킹",
      title: `멜트다운 경보 · ${SUIT_INFO[color].name}`,
      description: `${SUIT_INFO[color].name} 카드 무력화 · 같은 패턴 반복 시 출력 -25%`,
      counterTip: `${SUIT_INFO[color].name} 비중을 줄이고 점화마다 다른 패턴으로 돌파하세요.`,
      mutedColor: color,
      repeatPenaltyFactor: 0.75,
    }),
  },
  "null-knight": {
    minStage: 1,
    build: () => ({
      bossName: "널 나이트",
      title: "절연 장막",
      description: "원소 반응이 일어나지 않음",
      counterTip: "반응 없이도 출력이 나는 동색과 패턴 레벨을 준비하세요.",
      blocksReactions: true,
    }),
  },
  "hour-reaper": {
    minStage: 2,
    build: () => ({
      bossName: "아워 리퍼",
      title: "시간 절단",
      description: "점화 -1",
      counterTip: "한 방이 큰 패턴을 모으고, 예비 점화 보상을 노려보세요.",
      handDelta: -1,
    }),
  },
  "gravity-titan": {
    minStage: 2,
    build: () => ({
      bossName: "그래비티 타이탄",
      title: "중력 붕괴",
      description: "숫자 7 이상 카드 무력화",
      counterTip: "낮은 숫자와 0을 강화해 두면 흔들리지 않습니다.",
      mutedFromRank: 7,
    }),
  },
  "fog-widow": {
    minStage: 1,
    build: () => ({
      bossName: "포그 위도우",
      title: "짙은 안개",
      description: "첫 점화 출력 절반",
      counterTip: "첫 점화는 가볍게 던져 다음 패의 잔류 원소를 준비하세요.",
      firstHandFactor: 0.5,
    }),
  },
  "pack-hydra": {
    minStage: 1,
    build: () => ({
      bossName: "팩 하이드라",
      title: "포식 본능",
      description: "패턴에 든 카드가 5장보다 적으면 출력 -30%",
      counterTip: "직렬·동색·융합처럼 다섯 장으로 이루는 패턴을 노리세요.",
      shortHandFactor: 0.7,
    }),
  },
};

export const BOSS_IDS = Object.keys(BOSSES) as BossId[];

let lastOrder: { readonly key: string; readonly order: readonly BossId[] } | null = null;

/** Every boss once in random order, except that harsh ones wait for their stage. */
function bossOrder(seed: string, cycle: number): readonly BossId[] {
  const key = `${seed}:boss:${cycle}`;
  if (lastOrder?.key === key) return lastOrder.order;
  const pool = [...shuffle(BOSS_IDS, hashSeed(key)).values];
  const order = BOSS_IDS.map((_, index) => {
    const stage = cycle * BOSS_IDS.length + index + 1;
    return pool.splice(pool.findIndex((id) => BOSSES[id].minStage <= stage), 1)[0];
  });
  lastOrder = { key, order };
  return order;
}

/** The boss waiting at the end of a stage. The seed fixes it, so screens can show it early. */
export function bossForStage(run: Pick<RunState, "seed">, stage: number): BossDebuffInfo {
  const index = Math.max(1, stage) - 1;
  const bossId = bossOrder(run.seed, Math.floor(index / BOSS_IDS.length))[index % BOSS_IDS.length];
  const color = CARD_COLORS[hashSeed(`${run.seed}:boss-suit:${stage}`) % CARD_COLORS.length];
  return { bossId, ...BOSSES[bossId].build(color) };
}

/** The rule in force this round, or null when the round has none. */
export function activeBoss(run: Pick<RunState, "seed" | "ante" | "round" | "deckId">): BossDebuffInfo | null {
  return hasBossRule(run, run.round) ? bossForStage(run, run.ante) : null;
}

export function hasBossRule(run: Pick<RunState, "deckId">, round: RoundType): boolean {
  return round === "boss" || run.deckId === "collapse";
}

export type MuteTest = (card: Pick<GameCard, "color" | "rank">) => boolean;

export function isMutedBy(boss: BossDebuffInfo | null, card: Pick<GameCard, "color" | "rank">): boolean {
  return Boolean(boss) && (card.color === boss!.mutedColor || card.rank >= (boss!.mutedFromRank ?? Infinity));
}

/** Everything the boss multiplies a hand by. */
export function bossHandFactor(
  boss: BossDebuffInfo | null,
  handType: HandType,
  handHistory: readonly HandType[],
  patternCards: number,
): number {
  if (!boss) return 1;
  return (handHistory.includes(handType) ? boss.repeatPenaltyFactor ?? 1 : 1)
    * (handHistory.length === 0 ? boss.firstHandFactor ?? 1 : 1)
    * (patternCards < MAX_PLAY_CARDS ? boss.shortHandFactor ?? 1 : 1);
}
