import { SUIT_INFO, bossDebuffForRun, type BossId } from "./constants";
import type { AppliedEffect, BossTrophy, GameCard, HandType, RunState } from "./types";

/** Coins paid instead when the player leaves the trophy behind. */
export const TROPHY_COINS = 10;

const MUTE_CROWN_POWER = 8;
const LOOP_GEAR_BOOST = 0.15;
const DRAIN_COIL_HYPE = 2;
const KING_SCEPTER_BOOST = 0.15;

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
        description: `득점한 ${SUIT_INFO[trophy.color ?? "red"].name} 카드마다 +${MUTE_CROWN_POWER} POWER`,
      };
    case "loop-crusher":
      return { name: "루프 톱니", description: `이번 라운드에 낸 패턴을 다시 내면 MAYHEM ×${1 + LOOP_GEAR_BOOST}` };
    case "freeze-warden":
      return { name: "빙결 심장", description: "라운드마다 버리기 +1" };
    case "drain-lord":
      return { name: "흡수 코일", description: `모든 핸드에 +${DRAIN_COIL_HYPE} HYPE` };
    case "mayhem-king":
      return { name: "광대의 홀", description: `모든 핸드에 MAYHEM ×${1 + KING_SCEPTER_BOOST}` };
  }
}

/** The trophy the current boss drops, or null outside boss rounds. */
export function trophyFromBoss(state: Pick<RunState, "ante" | "round" | "seed">): BossTrophy | null {
  const boss = bossDebuffForRun(state.ante, state.round, state.seed);
  if (!boss) return null;
  return boss.bossId === "mute-queen" ? { bossId: boss.bossId, color: boss.mutedColor } : { bossId: boss.bossId };
}

export function countTrophies(state: Pick<RunState, "trophies">, bossId: BossId): number {
  return (state.trophies ?? []).filter((trophy) => trophy.bossId === bossId).length;
}

/** Score effects of held trophies. Copies from endless loops add up linearly. */
export function trophyEffects(
  trophies: readonly BossTrophy[],
  scoringCards: readonly GameCard[],
  handType: HandType,
  handHistory: readonly HandType[],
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
    const copies = trophies.filter(({ bossId }) => bossId === trophy.bossId).length;
    switch (trophy.bossId) {
      case "mute-queen":
        for (const card of scoringCards) {
          if (card.color === trophy.color) add(trophy, { chips: MUTE_CROWN_POWER, sourceCardId: card.id });
        }
        break;
      case "loop-crusher":
        if (handHistory.includes(handType) && !boosted.has(trophy.bossId)) {
          boosted.add(trophy.bossId);
          add(trophy, { xMultiplier: 1 + LOOP_GEAR_BOOST * copies });
        }
        break;
      case "drain-lord":
        add(trophy, { multiplier: DRAIN_COIL_HYPE });
        break;
      case "mayhem-king":
        if (!boosted.has(trophy.bossId)) {
          boosted.add(trophy.bossId);
          add(trophy, { xMultiplier: 1 + KING_SCEPTER_BOOST * copies });
        }
        break;
      case "freeze-warden":
        break;
    }
  }
  return effects;
}
