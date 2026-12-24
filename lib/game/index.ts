// Stable public API for the UI, persistence layer, and server-side replay.
export * from "./types";
export * from "./constants";
export * from "./garage-config";
export { BOSSES_TO_WIN, BOSS_IDS, activeBoss, bossForStage, hasBossRule, isMutedBy, type BossDebuffInfo } from "./bosses";
export { DECKS, DECK_IDS, deckAfter, deckOf, isDeckOpen, startingCards, targetFor, type DeckDefinition } from "./decks";

export {
  createRun,
  createPlayableRun,
  type BossRewardChoice,
  chooseStarterMod,
  playHand,
  previewHand,
  discardCards,
  claimRoundReward,
  buyJoker,
  buyUnoCard,
  buyHandUpgrade,
  buyVoucher,
  buyDeckWork,
  buyCardPack,
  choosePackCard,
  takePackChoices,
  buyShopOffer,
  sellJoker,
  rerollShop,
  setHotSwapColor,
  leaveShop,
  startRound,
  skipRound,
  nextRound,
} from "./engine";

export {
  CHAIN_BONUS,
  OVERFLOW_CAP,
  REACTIONS,
  reactionBetween,
  reactionEffectText,
  reactionsFor,
  type ReactionDefinition,
  type ReactionId,
  type TriggeredReaction,
} from "./reactions";
export { VOUCHER_CATALOG, VOUCHER_IDS, VOUCHER_PRICE, rulesOf, voucherForStage, type TableRules, type VoucherDefinition } from "./vouchers";
export { TROPHY_COINS, trophyFromBoss, trophyInfo, type TrophyInfo } from "./trophies";
export { replayRun, RunReplayError, verifyFinishedRun, type VerifiedResult } from "./replay";

export { PACK_DEFINITIONS, PackGenerator, RARITY_ORDER } from "./packs";

export { createNumberDeck, drawCards, shuffledDeck } from "./deck";
export {
  evaluateHand,
  isStraight,
  isFlush,
  isStraightType,
  isFlushType,
} from "./hands";
export { calculateHandScore } from "./scoring";
export { applyJokers } from "./jokers";
export {
  applyCommunityUno,
  pickOptimalMayhemColor,
  previewMayhemActivation,
  validateCommunityUnoCard,
  assertValidCommunityUnoCard,
  describeUnoModule,
  isKnownUnoModule,
  UNO_BASE_DESCRIPTION,
  UNO_BUILDER_RULE,
} from "./uno";
export { hashSeed, nextRandom, randomInt, shuffle } from "./rng";
