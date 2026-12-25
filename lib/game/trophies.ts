import { bossForStage } from "./bosses";
import { MAX_PLAY_CARDS, SUIT_INFO } from "./constants";
import type { AppliedEffect, BossId, BossTrophy, GameCard, HandType, RunState } from "./types";

/** Trophies held at once. The oldest makes room, so a run never piles them up. */
export const TROPHY_SLOTS = 2;
/** Coins paid instead when the player leaves the trophy behind. */
export const TROPHY_COINS = 10;

const MUTE_CROWN_POWER = 8;
const LOOP_GEAR_BOOST = 0.15;
const DRAIN_COIL_HYPE = 2;
const KING_SCEPTER_BOOST = 0.15;
const KNIGHT_SHARD_BOOST = 0.1;
const REAPER_CLOCK_BOOST = 0.25;
const TITAN_CORE_POWER = 6;
const WIDOW_LANTERN_BOOST = 0.2;
const HYDRA_FANG_POWER = 15;

export interface TrophyInfo {
  readonly name: string;
  readonly description: string;
}

/** Each trophy turns the beaten boss's own rule around in the player's favour. */
export function trophyInfo(trophy: BossTrophy): TrophyInfo {
  switch (trophy.bossId) {
    case "mute-queen":
      return {
        name: "침묵의 왕관",
        description: `연소한 ${SUIT_INFO[trophy.color ?? "red"].name} 카드마다 연료 +${MUTE_CROWN_POWER}`,
      };
    case "loop-crusher":
      return { name: "루프 톱니", description: `이번 라운드에 낸 패턴을 다시 내면 온도 ×${1 + LOOP_GEAR_BOOST}` };
    case "freeze-warden":
      return { name: "빙결 심장", description: "라운드마다 배출 +1" };
    case "drain-lord":
      return { name: "흡수 코일", description: `모든 점화에 온도 +${DRAIN_COIL_HYPE}` };
    case "mayhem-king":
      return { name: "광대의 홀", description: `모든 점화에 온도 ×${1 + KING_SCEPTER_BOOST}` };
    case "null-knight":
      return { name: "공명 파편", description: `원소 반응이 일어난 점화에 온도 ×${1 + KNIGHT_SHARD_BOOST}` };
    case "hour-reaper":
      return { name: "멈춘 초침", description: `마지막 점화에 온도 ×${1 + REAPER_CLOCK_BOOST}` };
    case "gravity-titan":
      return { name: "중력핵", description: `연소한 7 이상 카드마다 연료 +${TITAN_CORE_POWER}` };
    case "fog-widow":
      return { name: "안개 등불", description: `라운드 첫 점화에 온도 ×${1 + WIDOW_LANTERN_BOOST}` };
    case "pack-hydra":
      return { name: "히드라 송곳니", description: `5장을 내면 연료 +${HYDRA_FANG_POWER}` };
  }
}

/** The trophy the current boss drops, or null outside boss rounds. */
export function trophyFromBoss(state: Pick<RunState, "ante" | "round" | "seed">): BossTrophy | null {
  if (state.round !== "boss") return null;
  const boss = bossForStage(state, state.ante);
  return boss.bossId === "mute-queen" ? { bossId: boss.bossId, color: boss.mutedColor } : { bossId: boss.bossId };
}

export function countTrophies(state: Pick<RunState, "trophies">, bossId: BossId): number {
  return (state.trophies ?? []).filter((trophy) => trophy.bossId === bossId).length;
}

export interface TrophyContext {
  readonly scoringCards: readonly GameCard[];
  readonly cardCount: number;
  readonly handType: HandType;
  readonly handHistory: readonly HandType[];
  /** Hands left before this one is played. */
  readonly handsLeft: number;
  readonly reacted: boolean;
}

/** Score effects of held trophies. Copies from endless loops add up linearly. */
export function trophyEffects(
  trophies: readonly BossTrophy[],
  { scoringCards, cardCount, handType, handHistory, handsLeft, reacted }: TrophyContext,
): readonly AppliedEffect[] {
  const effects: AppliedEffect[] = [];
  const add = (trophy: BossTrophy, values: Partial<AppliedEffect>) => effects.push({
    sourceId: `trophy-${trophy.bossId}`,
    sourceName: trophyInfo(trophy).name,
    description: trophyInfo(trophy).description,
    sourceKind: "trophy",
    ...values,
  });
  const boosted = new Set<BossId>();

  for (const trophy of trophies) {
    /** Copies share one multiplier instead of compounding. */
    const boost = (share: number) => {
      if (boosted.has(trophy.bossId)) return;
      boosted.add(trophy.bossId);
      add(trophy, { xMultiplier: 1 + share * trophies.filter(({ bossId }) => bossId === trophy.bossId).length });
    };
    const perCard = (matches: (card: GameCard) => boolean, chips: number) => {
      for (const card of scoringCards) if (matches(card)) add(trophy, { chips, sourceCardId: card.id });
    };
    switch (trophy.bossId) {
      case "mute-queen":
        perCard(({ color }) => color === trophy.color, MUTE_CROWN_POWER);
        break;
      case "gravity-titan":
        perCard(({ rank }) => rank >= 7, TITAN_CORE_POWER);
        break;
      case "loop-crusher":
        if (handHistory.includes(handType)) boost(LOOP_GEAR_BOOST);
        break;
      case "mayhem-king":
        boost(KING_SCEPTER_BOOST);
        break;
      case "null-knight":
        if (reacted) boost(KNIGHT_SHARD_BOOST);
        break;
      case "hour-reaper":
        if (handsLeft === 1) boost(REAPER_CLOCK_BOOST);
        break;
      case "fog-widow":
        if (handHistory.length === 0) boost(WIDOW_LANTERN_BOOST);
        break;
      case "drain-lord":
        add(trophy, { multiplier: DRAIN_COIL_HYPE });
        break;
      case "pack-hydra":
        if (cardCount >= MAX_PLAY_CARDS) add(trophy, { chips: HYDRA_FANG_POWER });
        break;
      case "freeze-warden":
        break;
    }
  }
  return effects;
}
