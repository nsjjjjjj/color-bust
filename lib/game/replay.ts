import { CATALYST_IDS } from "./catalysts";
import { CARD_COLORS, JOKER_IDS, RULESET_VERSION } from "./constants";
import { DECK_IDS, MAX_HEAT } from "./decks";
import {
  buyShopOffer,
  chooseStarterMod,
  claimRoundReward,
  createPlayableRun,
  discardCards,
  leaveShop,
  nextRound,
  playHand,
  rerollShop,
  sellJoker,
  sellCatalyst,
  goEndless,
  isEndless,
  moveCore,
  setHotSwapColor,
  skipRound,
  startRound,
  takePackChoices,
  spendCatalyst,
} from "./engine";
import { GameRuleError, type CardColor, type CatalystId, type DeckId, type JokerId, type RunMode, type RunState } from "./types";

/** About 50 stages of play; keeps a forged log from tying up the server. */
const MAX_ACTIONS = 3_000;

export class RunReplayError extends Error {}

type Payload = Readonly<Record<string, unknown>>;

function text(payload: Payload, key: string): string {
  const value = payload[key];
  if (typeof value !== "string") throw new RunReplayError(`Action field ${key} must be a string.`);
  return value;
}

function optionalText(payload: Payload, key: string): string | undefined {
  return payload[key] === undefined ? undefined : text(payload, key);
}

function texts(payload: Payload, key: string): string[] {
  const value = payload[key];
  if (!Array.isArray(value) || value.length > 40 || !value.every((item) => typeof item === "string")) {
    throw new RunReplayError(`Action field ${key} must be a list of ids.`);
  }
  return value;
}

function color(value: string): CardColor {
  if (!CARD_COLORS.includes(value as CardColor)) throw new RunReplayError("Unknown card colour.");
  return value as CardColor;
}

function applyAction(run: RunState, type: string, payload: Payload): RunState {
  switch (type) {
    case "choose-starter-mod": {
      if (payload.skipped === true) return chooseStarterMod(run, null);
      const jokerId = text(payload, "jokerId") as JokerId;
      if (!JOKER_IDS.includes(jokerId)) throw new RunReplayError("Unknown starter.");
      return chooseStarterMod(run, jokerId);
    }
    case "play-hand":
      return playHand(run, texts(payload, "cardIds"), Array.isArray(payload.slots) ? payload.slots : undefined).state;
    case "use-catalyst": {
      const id = text(payload, "catalystId") as CatalystId;
      if (!CATALYST_IDS.includes(id)) throw new RunReplayError("Unknown catalyst.");
      return spendCatalyst(run, id, texts(payload, "cardIds"));
    }
    case "sell-catalyst":
      return sellCatalyst(run, text(payload, "catalystId") as CatalystId);
    case "discard":
      return discardCards(run, texts(payload, "cardIds"));
    case "buy-joker":
    case "buy-catalyst":
    case "upgrade-hand":
    case "buy-card-pack":
    case "buy-voucher":
    case "buy-deck-work":
      return buyShopOffer(run, text(payload, "offerId"), optionalText(payload, "targetCardId"));
    case "take-pack-choices":
      return takePackChoices(run, texts(payload, "choiceIds"), optionalText(payload, "targetCardId"));
    case "sell-joker":
      return sellJoker(run, text(payload, "instanceId"));
    case "move-core":
      return moveCore(run, text(payload, "instanceId"), payload.step === -1 ? -1 : 1);
    case "reroll-shop":
      return rerollShop(run);
    case "claim-reward":
      return claimRoundReward(run, payload.bossChoice === "none" ? "none" : "trophy", typeof payload.dropTrophy === "number" ? payload.dropTrophy : 0);
    case "set-hot-swap":
      return setHotSwapColor(run, color(text(payload, "color")), text(payload, "instanceId"));
    case "go-endless":
      return goEndless(run);
    case "leave-shop":
      return leaveShop(run);
    case "start-round":
      return startRound(run);
    case "next-round":
      return nextRound(run);
    case "skip-round":
      return skipRound(run);
    default:
      throw new RunReplayError(`Unknown action ${type}.`);
  }
}

/**
 * Plays a saved run again from its seed and returns the state the rules give.
 * Only the seed, mode, deck, and actions are read, so edited scores, coins, cards, or
 * targets in the snapshot have no effect. Throws RunReplayError when an action
 * was not legal at that moment.
 */
export function replayRun(saved: unknown): RunState {
  const { seed, mode, rules, deckId, heat = 0, guided, actionLog } = (saved ?? {}) as Record<string, unknown>;
  if (rules !== RULESET_VERSION) throw new RunReplayError("The run was played under other rules.");
  if (typeof seed !== "string" || seed.length > 200) throw new RunReplayError("Invalid seed.");
  if (mode !== "standard" && mode !== "endless") throw new RunReplayError("Invalid mode.");
  if (!Array.isArray(actionLog) || actionLog.length > MAX_ACTIONS) throw new RunReplayError("Invalid action log.");

  if (!DECK_IDS.includes(deckId as DeckId)) throw new RunReplayError("Unknown deck.");

  if (!Number.isInteger(heat) || (heat as number) < 0 || (heat as number) > MAX_HEAT) throw new RunReplayError("Unknown heat.");

  // Only a first standard run is ever guided; its easier stage 1 is not for other runs.
  if (guided === true && (mode !== "standard" || deckId !== "core" || heat !== 0)) throw new RunReplayError("Invalid guided run.");

  let run = createPlayableRun(mode as RunMode, seed, { deckId: deckId as DeckId, heat: heat as number, guided: guided === true });
  for (const [index, action] of actionLog.entries()) {
    const { type, payload } = (action ?? {}) as Record<string, unknown>;
    if (typeof type !== "string" || typeof payload !== "object" || payload === null) {
      throw new RunReplayError(`Action ${index + 1} is malformed.`);
    }
    try {
      run = applyAction(run, type, payload as Payload);
    } catch (error) {
      if (error instanceof RunReplayError) throw error;
      if (error instanceof GameRuleError) {
        throw new RunReplayError(`Action ${index + 1} (${type}) broke a rule: ${error.code}.`);
      }
      throw error;
    }
    // Item ids come from the log length, so each step must log exactly one action.
    if (run.actionLog.length !== index + 1) throw new RunReplayError(`Action ${index + 1} left no record.`);
  }
  return run;
}

/** The result a finished run really reached; the only numbers a ranking may use. */
export interface VerifiedResult {
  readonly mode: RunMode;
  readonly score: number;
  readonly ante: number;
}

/** Replays a saved run and returns its true result. Throws unless it is over. */
export function verifyFinishedRun(saved: unknown): VerifiedResult {
  const run = replayRun(saved);
  if (run.phase !== "won" && run.phase !== "lost") throw new RunReplayError("The run is not finished.");
  return { mode: isEndless(run) ? "endless" : "standard", score: run.stats.totalScore, ante: run.ante };
}
