import { reactionBetween } from "../game/reactions";
import type { CardColor, GameCard, RunState } from "../game/types";

export type GuideButton = "play" | "discard" | "catalyst";

/** What a first run points at next: at most one move, and one short line. */
export interface GuideCue {
  readonly pick?: readonly string[];
  readonly drop?: readonly string[];
  readonly button?: GuideButton;
  readonly line?: string;
}

const NONE: GuideCue = {};

function sameCards(wanted: readonly GameCard[], selectedIds: readonly string[]): "none" | "part" | "all" | "other" {
  if (selectedIds.length === 0) return "none";
  if (!selectedIds.every((id) => wanted.some((card) => card.id === id))) return "other";
  return selectedIds.length === wanted.length ? "all" : "part";
}

/** Points at the cards until they are chosen, then at the button. */
function lead(
  wanted: readonly GameCard[],
  selectedIds: readonly string[],
  button: GuideButton,
  line: string,
): GuideCue {
  const progress = sameCards(wanted, selectedIds);
  if (wanted.length === 0 || progress === "other") return NONE;
  if (progress === "all") return { button, line };
  const left = wanted.filter((card) => !selectedIds.includes(card.id)).map(({ id }) => id);
  return button === "discard" ? { drop: left, line } : { pick: left, line };
}

function reactingPair(hand: readonly GameCard[]): readonly GameCard[] {
  for (const card of hand) {
    const partner = hand.find((other) => other.rank === card.rank && reactionBetween(card.color, other.color));
    if (partner) return [card, partner];
  }
  return [];
}

function commonestSuit(hand: readonly GameCard[]): readonly GameCard[] {
  const suits = new Map<CardColor, GameCard[]>();
  for (const card of hand) suits.set(card.color, [...(suits.get(card.color) ?? []), card]);
  return [...suits.values()].sort((a, b) => b.length - a.length)[0] ?? [];
}

/**
 * Stage 1 of a first run teaches by situation. Each round's set deal has one
 * thing to notice, and the cue only names that thing. Any other play is fine
 * and silences it.
 */
export function guideCue(
  run: Pick<RunState, "guided" | "ante" | "roundNumber" | "phase" | "hand" | "handHistory" | "residues" | "discardsLeft" | "unoUsedThisAnte" | "communityUno">,
  selectedIds: readonly string[],
  catalystArmed: boolean,
): GuideCue {
  if (!run.guided || run.ante !== 1 || run.phase !== "playing") return NONE;
  const opening = run.handHistory.length === 0;

  if (run.roundNumber === 1) {
    if (opening) return lead(reactingPair(run.hand), selectedIds, "play", "같은 숫자 두 장");
    // The glowing cards already show what reacts, so only the goal is named.
    return run.residues?.length && selectedIds.length === 0 ? { line: "남은 원소 위에 다른 원소를" } : NONE;
  }
  if (run.roundNumber === 2 && opening) {
    const suit = commonestSuit(run.hand);
    if (suit.length >= 5) return lead(suit.slice(0, 5), selectedIds, "play", "같은 색 다섯 장");
    const rest = run.hand.filter((card) => !suit.includes(card)).slice(0, 5);
    return run.discardsLeft > 0 ? lead(rest, selectedIds, "discard", "안 맞는 카드는 버리고 새로 뽑기") : NONE;
  }
  if (run.roundNumber === 3 && !run.unoUsedThisAnte && run.communityUno.length > 0 && !catalystArmed) {
    return { button: "catalyst", line: "촉매는 라운드마다 한 번" };
  }
  return NONE;
}
