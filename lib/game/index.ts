// Stable public API for the UI, persistence layer, and server-side replay.
export * from "./types";
export * from "./constants";
export * from "./garage-config";
export { BOSSES_TO_WIN, BOSS_IDS, activeBoss, bossForStage, hasBossRule, isMutedBy, type BossDebuffInfo } from "./bosses";
export { DECKS, DECK_IDS, HEAT_LEVELS, MAX_HEAT, deckAfter, deckOf, isDeckOpen, startingCards, targetFor, type DeckDefinition } from "./decks";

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
  buyCatalyst,
  spendCatalyst,
  buyHandUpgrade,
  buyVoucher,
  buyDeckWork,
  buyCardPack,
  choosePackCard,
  takePackChoices,
  buyShopOffer,
  moveCore,
  sellJoker,
  sellCatalyst,
  goEndless,
  isEndless,
  rerollShop,
  setHotSwapColor,
  leaveShop,
  startRound,
  skipRound,
  nextRound,
} from "./engine";

export {
  CHAIN_BONUS,
  POISON_PER_STAGE,
  chainLength,
  OVERFLOW_CAP,
  REACTIONS,
  reactionBetween,
  reactionEffectText,
  reactionsFor,
  type ReactionDefinition,
  type TriggeredReaction,
} from "./reactions";
export { VOUCHER_CATALOG, VOUCHER_IDS, VOUCHER_PRICE, rulesOf, voucherForStage, type TableRules, type VoucherDefinition } from "./vouchers";
export { TROPHY_SLOTS, trophyFromBoss, trophyInfo, type TrophyInfo } from "./trophies";
export { replayRun, RunReplayError, verifyFinishedRun, type VerifiedResult } from "./replay";

export { PACK_DEFINITIONS, PackGenerator } from "./packs";

export { createNumberDeck, drawCards, shuffledDeck } from "./deck";
export {
  evaluateHand,
  isStraight,
  isFlush,
  isStraightType,
  isFlushType,
} from "./hands";
export { calculateHandScore } from "./scoring";
export { applyJokers, mirroredCore } from "./jokers";
export { coresLink, linkedCores } from "./core-links";
export { COATINGS, COATING_IDS, COATING_MOMENTS, type CoatingDefinition, type CoatingMoment } from "./coatings";
export { CATALYSTS, CATALYST_IDS, CATALYST_SLOTS, catalystBlock, type CatalystDefinition } from "./catalysts";
export { upgradeRun } from "./upgrade-run";
export { hashSeed, nextRandom, randomInt, shuffle } from "./rng";
