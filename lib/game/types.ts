export const COLORS = ["red", "blue", "green", "yellow"] as const;

export type CardColor = (typeof COLORS)[number];
export type CardRank = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;

export interface GameCard {
  readonly id: string;
  readonly color: CardColor;
  readonly rank: CardRank;
  /** Optional in-run tuning applied by Garage work or card packs. */
  readonly enhancement?: CardEnhancement;
  /** Painted on by a catalyst for the rest of the run; sits beside the enhancement. */
  readonly coating?: CoatingId;
  /** Hands a counting coating has burned in. */
  readonly coatingUses?: number;
  /** Pack provenance only; normal deck cards may omit it. */
  readonly rarity?: CardRarity;
}

export type CardEnhancement = "charged" | "amplified" | "minted" | "overclocked";
export type CoatingId =
  | "gilt"
  | "bounty"
  | "rekindle"
  | "heatsink"
  | "growth"
  | "volatile"
  | "trigger"
  | "conductive"
  | "salvage"
  | "settling"
  | "lucky";
export type CardRarity = "common" | "uncommon" | "rare" | "legendary";

export type ReactionId = "toxic-blast" | "overcharge" | "steam-burst" | "chain-bolt" | "acid-current" | "crystallize";

export const HAND_TYPES = [
  "high-card",
  "pair",
  "two-pair",
  "three-of-a-kind",
  "straight",
  "flush",
  "full-house",
  "four-of-a-kind",
  "straight-flush",
] as const;

export type HandType = (typeof HAND_TYPES)[number];
export type RunMode = "standard" | "endless";
export type RunPhase = "select" | "playing" | "reward" | "shop" | "won" | "lost";
export type RoundType = "small" | "surge" | "big" | "boss";
/** Rewards granted for skipping a non-boss round on the route screen. */
export type SkipTagId =
  | "cash-drop"
  | "overload"
  | "black-market"
  | "extra-hand"
  | "extra-discard"
  | "half-price"
  | "boss-bounty"
  | "deck-surge";
/** Permanent run upgrades. One is on sale per stage. */
export type VoucherId =
  | "spare-hand"
  | "spare-discard"
  | "wide-hand"
  | "core-socket"
  | "wholesale"
  | "reroll-valve"
  | "interest"
  | "reactor-amp";

export interface HandRule {
  readonly type: HandType;
  readonly name: string;
  /** What to play for it, in a few words. */
  readonly recipe: string;
  readonly baseChips: number;
  readonly baseMultiplier: number;
  readonly chipsPerLevel: number;
  readonly multiplierPerLevel: number;
}

export interface EvaluatedHand {
  readonly type: HandType;
  readonly selectedCardIds: readonly string[];
  readonly scoringCardIds: readonly string[];
}

export type JokerId =
  | "zero-day"
  | "redline"
  | "blue-buffer"
  | "green-loop"
  | "yellow-ticket"
  | "odd-signal"
  | "even-signal"
  | "cache-hit"
  | "splash-mode"
  | "spectrum-analyzer"
  | "monochrome-monitor"
  | "sequence-accelerator"
  | "full-stack"
  | "spare-battery"
  | "last-commit"
  | "version-control"
  | "cmyk-core"
  | "combo-compiler"
  | "hot-swap"
  | "null-pointer"
  | "pattern-archive"
  | "discard-furnace"
  | "deck-sculptor"
  | "growth-ledger"
  | "gold-bullion"
  | "mint-press"
  | "flush-dividend"
  | "high-roller"
  | "crimson-prism"
  | "straight-reactor"
  | "overload-forge"
  | "minimalist-blade"
  | "chromatic-lens"
  | "shortcut-bridge"
  | "pocket-baron"
  | "ace-of-zeros"
  | "spark-hound"
  | "chain-spider"
  | "thunder-bull"
  | "plague-rat"
  | "kettle-genie"
  | "storm-eel"
  | "acid-snail"
  | "crystal-hedgehog"
  | "ash-golem"
  | "chain-dragon"
  | "prism-moth"
  | "reaction-glutton"
  | "coin-chemist"
  | "coat-smith"
  | "wax-fairy"
  | "catalyst-ghost"
  | "still-monk"
  | "echo-bell"
  | "imp-stoker"
  | "twin-piston"
  | "last-train"
  | "gilt-parrot"
  | "ember-fox"
  | "tide-drummer"
  | "moss-giant"
  | "storm-cat"
  | "lucky-seven"
  | "mirror-cog"
  | "maestro"
  | "ringleader"
  | "scrap-shark"
  | "perpetual-engine"
  | "venom-brewer"
  | "night-owl"
  | "ash-collector"
  | "cell-vat"
  | "medicine-rack"
  | "distiller"
  | "eternal-flask"
  | "catalyst-scholar"
  | "frost-emperor"
  | "jackpot-gauge"
  | "loaded-gear"
  | "demolition-hammer"
  | "cell-doubler"
  | "twin-mirror"
  | "critical-break"
  | "cracked-boiler"
  | "pattern-professor";

/** A metal poured over a core. It works on top of what the core does. */
export type CorePlating = "brass" | "redhot" | "prism";

export interface JokerDefinition {
  readonly id: JokerId;
  readonly name: string;
  readonly description: string;
  readonly rarity: CardRarity;
  readonly price: number;
}

export interface JokerInstance {
  readonly instanceId: string;
  readonly jokerId: JokerId;
  readonly acquiredRound: number;
  readonly selectedColor?: CardColor;
  readonly counter?: number;
  readonly plating?: CorePlating;
  /** What the shop charged. Selling never pays back more. */
  readonly paid?: number;
}

export type CatalystId =
  | "low-pulse"
  | "precision-glass"
  | "first-signal"
  | "crimson-focus"
  | "prism-surge"
  | "color-overdrive"
  | "echo-chamber"
  | "final-spark"
  | "chain-fuse"
  | "venom-vial"
  | "furnace-door"
  | "pressure-valve"
  | "mold-press"
  | "fuel-spray"
  | "heat-spray"
  | "mint-spray"
  | "critical-spray"
  | "element-bath"
  | "purge-bomb"
  | "twin-crucible"
  | "echo-flask"
  | "core-seed"
  | "gold-press"
  | "pattern-blueprint"
  | "black-sun"
  | "plating-forge"
  | "core-mold"
  | `coat-${CoatingId}`;

export type BossId =
  | "mute-queen"
  | "loop-crusher"
  | "freeze-warden"
  | "drain-lord"
  | "mayhem-king"
  | "null-knight"
  | "hour-reaper"
  | "gravity-titan"
  | "fog-widow"
  | "pack-hydra";

/** Starting decks, easiest first. */
export type DeckId = "core" | "coolant" | "surge" | "scrap" | "glass" | "twin" | "collapse";

export interface AppliedEffect {
  readonly sourceId: string;
  readonly sourceName: string;
  readonly description: string;
  readonly chips?: number;
  readonly multiplier?: number;
  readonly xMultiplier?: number;
  readonly coins?: number;
  /** Lets the presentation resolve a card and its core triggers as one beat. */
  readonly sourceCardId?: string;
  readonly sourceKind?: "card" | "mod" | "catalyst" | "reaction" | "trophy" | "table";
  /** Reactions only: the other card, the residue slot, and the place in the chain. */
  readonly partnerCardId?: string;
  readonly residueSlot?: number;
  readonly chain?: number;
  /** Which burn of its card this belongs to: none for the first, and from 1 on after the card's reactions. */
  readonly wave?: number;
  /** A core made the card burn once more. */
  readonly again?: boolean;
}

/** What a hand leaves behind besides its score. */
export interface Aftermath {
  /** Cards drawn beyond the refill. */
  readonly draws: number;
  /** Discards won back. */
  readonly discards: number;
  /** POWER every later hand of the round gains. */
  readonly poison: number;
  /** Table slots whose residue now stays until the round ends. */
  readonly settled: readonly number[];
}

export interface ScoreBreakdown {
  readonly handType: HandType;
  readonly handName: string;
  readonly handLevel: number;
  readonly selectedCardIds: readonly string[];
  readonly scoringCardIds: readonly string[];
  /** Scoring cards the boss silenced; they add no POWER. */
  readonly mutedCardIds?: readonly string[];
  readonly baseChips: number;
  readonly numericChips: number;
  readonly jokerChipBonus: number;
  readonly baseMultiplier: number;
  readonly jokerMultiplierBonus: number;
  readonly jokerXMultiplier: number;
  readonly chips: number;
  readonly multiplier: number;
  readonly total: number;
  readonly coinGain: number;
  readonly roundReward: number;
  readonly appliedJokers: readonly AppliedEffect[];
  readonly appliedCardEffects?: readonly AppliedEffect[];
  /** Elemental reactions between neighbouring scoring cards, in play order. */
  readonly appliedReactions?: readonly AppliedEffect[];
  readonly appliedTrophies?: readonly AppliedEffect[];
  readonly appliedCatalysts?: readonly AppliedEffect[];
  /** Poison earlier hands of the round left on the table. */
  readonly appliedTable?: readonly AppliedEffect[];
  readonly aftermath?: Aftermath;
  /** Exact score reduced by the active Boss Blind debuff on this hand, if any. */
  readonly bossScoreLost?: number;
  /** Short ordered combo causes for presentation (e.g., ["빨강 카드", "화염 심장", "사원소 왕관"]). */
  readonly comboRecipe?: readonly string[];
}

export interface JokerShopOffer {
  readonly id: string;
  readonly kind: "joker";
  readonly price: number;
  readonly jokerId: JokerId;
}

export interface HandUpgradeShopOffer {
  readonly id: string;
  readonly kind: "hand-upgrade";
  readonly price: number;
  readonly handType: HandType;
}

export interface CatalystShopOffer {
  readonly id: string;
  readonly kind: "catalyst";
  readonly price: number;
  readonly catalystId: CatalystId;
}

export type DeckWorkKind =
  | "remove"
  | "clone"
  | "recolor"
  | "shift-up"
  | "shift-down"
  | "charge"
  | "amplify";

export interface DeckWorkShopOffer {
  readonly id: string;
  readonly kind: "deck-work";
  readonly price: number;
  readonly work: DeckWorkKind;
  readonly targetColor?: CardColor;
}

export type CardPackKind =
  | "standard"
  | "large"
  | "premium"
  | "modifier"
  | "upgrade"
  | "pattern"
  | "pattern-large"
  | "catalyst"
  /** Legacy save aliases. New shops never generate these values. */
  | "supply"
  | "glitch";

export interface CardPackShopOffer {
  readonly id: string;
  readonly kind: "card-pack";
  readonly price: number;
  readonly packKind: CardPackKind;
}

export interface VoucherShopOffer {
  readonly id: string;
  readonly kind: "voucher";
  readonly price: number;
  readonly voucherId: VoucherId;
}

export type ShopOffer = (
  | JokerShopOffer
  | HandUpgradeShopOffer
  | CatalystShopOffer
  | DeckWorkShopOffer
  | CardPackShopOffer
  | VoucherShopOffer
) & {
  /** Price before any discount. Missing on shops saved by older versions. */
  readonly fullPrice?: number;
};

export interface ShopState {
  readonly id: string;
  readonly offers: readonly ShopOffer[];
  /** Purchased slots stay visible until the player rerolls or leaves. */
  readonly soldOfferIds?: readonly string[];
  readonly rerollCost: number;
  readonly rerolls: number;
  /** Price multiplier granted by the half-price skip tag; kept across rerolls. */
  readonly priceFactor?: number;
}

export interface CardPackChoice {
  readonly id: string;
  readonly kind: "card";
  readonly rarity: CardRarity;
  readonly card: GameCard;
}

export interface ModifierPackChoice {
  readonly id: string;
  readonly kind: "modifier";
  readonly rarity: CardRarity;
  readonly jokerId: JokerId;
}

export interface UpgradePackChoice {
  readonly id: string;
  readonly kind: "upgrade";
  readonly rarity: CardRarity;
  readonly enhancement: CardEnhancement;
}

export interface PatternPackChoice {
  readonly id: string;
  readonly kind: "pattern";
  readonly rarity: CardRarity;
  readonly handType: HandType;
}

export interface CatalystPackChoice {
  readonly id: string;
  readonly kind: "catalyst";
  readonly rarity: CardRarity;
  readonly catalystId: CatalystId;
}

export type PackChoice =
  | CardPackChoice
  | ModifierPackChoice
  | UpgradePackChoice
  | PatternPackChoice
  | CatalystPackChoice;

export interface PackOpening {
  readonly offerId: string;
  readonly packKind: CardPackKind;
  readonly choices: readonly PackChoice[];
  readonly pickCount: number;
}

export interface Residue {
  /** Table slot, counted from the first submitted card. */
  readonly slot: number;
  readonly color: CardColor;
  /** Hardened: it stays in its slot until the round ends. */
  readonly settled?: true;
}

/** A beaten boss's power, held for the rest of the run. */
export interface BossTrophy {
  readonly bossId: BossId;
  /** The suit the Mute Queen silenced, which her crown now strengthens. */
  readonly color?: CardColor;
}

export interface RoundReward {
  readonly baseCoins: number;
  readonly handBonus: number;
  readonly reserveBonus: number;
  readonly modIncome: number;
  /** Paid by a held boss-bounty skip tag. */
  readonly tagBonus?: number;
  /** Offered by a beaten boss. The player may leave it. */
  readonly trophy?: BossTrophy;
  /** Coins the deck keeps back, already taken out of `total`. */
  readonly incomeCut?: number;
  /** Card pairs left in hand that collided into crystals, one coin each. */
  readonly overflow?: readonly (readonly [string, string])[];
  readonly total: number;
  readonly nextPhase: "shop" | "won";
}

export interface BestHandRecord {
  readonly handType: HandType;
  readonly handName: string;
  readonly total: number;
  readonly recipe: readonly string[];
  readonly ante: number;
  readonly round: RoundType;
}

export interface RunStats {
  readonly handsPlayed: number;
  readonly cardsDiscarded: number;
  readonly roundsCleared: number;
  readonly highestHandScore: number;
  readonly totalScore: number;
  readonly catalystsUsed: number;
  readonly handTypeCounts?: Readonly<Partial<Record<HandType, number>>>;
  readonly bestHand?: BestHandRecord | null;
  readonly bossScoreLost?: number;
  readonly roundBossScoreLost?: number;
  readonly roundsSkipped?: number;
}

export type RunActionType =
  | "choose-starter-mod"
  | "play-hand"
  | "discard"
  | "buy-joker"
  | "buy-catalyst"
  | "use-catalyst"
  | "buy-deck-work"
  | "buy-card-pack"
  | "buy-voucher"
  | "choose-pack-card"
  | "take-pack-choices"
  | "upgrade-hand"
  | "sell-joker"
  | "move-core"
  | "sell-catalyst"
  | "reroll-shop"
  | "claim-reward"
  | "set-hot-swap"
  | "leave-shop"
  | "start-round"
  | "skip-round"
  | "next-round"
  | "go-endless";

export interface RunActionRecord {
  readonly sequence: number;
  readonly type: RunActionType;
  readonly payload: Readonly<Record<string, string | number | boolean | readonly string[] | readonly number[]>>;
}

export interface RunState {
  readonly version: 1;
  readonly runId: string;
  readonly seed: string;
  readonly rngState: number;
  readonly phase: RunPhase;
  readonly mode: RunMode;
  /** A won standard run that plays on; it stays in the standard save but ranks as endless. */
  readonly wentEndless?: boolean;
  readonly ante: number;
  readonly round: RoundType;
  /** One-based number across the whole run. */
  readonly roundNumber: number;
  readonly hand: readonly GameCard[];
  readonly drawPile: readonly GameCard[];
  readonly discardPile: readonly GameCard[];
  /** Persistent run deck. Old v1 saves omit it and are normalized from zones. */
  readonly deck?: readonly GameCard[];
  readonly score: number;
  readonly target: number;
  readonly handsLeft: number;
  readonly discardsLeft: number;
  readonly coins: number;
  /** Economy effects earned during this round and paid on reward claim. */
  readonly roundIncome?: number;
  readonly jokers: readonly JokerInstance[];
  /** Three orthogonal build-defining Starter core offered at the start of Stage 1. */
  readonly starterModChoices?: readonly JokerId[];
  /** Skip rewards waiting for their trigger (next round, shop, or boss clear). */
  readonly tags?: readonly SkipTagId[];
  readonly trophies?: readonly BossTrophy[];
  readonly vouchers?: readonly VoucherId[];
  /** Elements the previous hand left on the table this round. */
  readonly residues?: readonly Residue[];
  /** POWER every hand gains from poison laid earlier this round. */
  readonly poison?: number;
  /** This round's acid current has already paid its discard back. */
  readonly acidSpent?: boolean;
  /** Kinds of reaction seen this round. */
  readonly seenReactions?: readonly ReactionId[];
  /** Rules this run started under. Missing on runs that predate verification. */
  readonly rules?: number;
  /** Missing on runs from before decks existed, which play as "core". */
  readonly deckId?: DeckId;
  /** Heat level the deck is played at; see `HEAT_LEVELS`. */
  readonly heat?: number;
  /** A first run: stage 1 deals set hands and opens one system at a time. */
  readonly guided?: boolean;
  readonly catalysts: readonly CatalystId[];
  /** Used boosts waiting for the next hand. */
  readonly charged?: readonly CatalystId[];
  /** The catalyst an echo flask would bring back. */
  readonly lastCatalyst?: CatalystId;
  /** The distiller has already paid out this round. */
  readonly distilled?: boolean;
  readonly handLevels: Readonly<Record<HandType, number>>;
  readonly handHistory: readonly HandType[];
  readonly shop: ShopState | null;
  readonly packOpening?: PackOpening | null;
  readonly pendingReward?: RoundReward | null;
  readonly stats: RunStats;
  readonly actionLog: readonly RunActionRecord[];
}

export interface CreateRunOptions {
  readonly seed?: string | number;
  readonly mode?: RunMode;
  readonly startingCoins?: number;
  readonly catalysts?: readonly CatalystId[];
  /** The UI opens on the route screen; simulations may start in the round. */
  readonly openOnRoute?: boolean;
  readonly deckId?: DeckId;
  /** Heat level the deck is played at; see `HEAT_LEVELS`. */
  readonly heat?: number;
  readonly guided?: boolean;
}

export interface PlayHandResult {
  readonly state: RunState;
  readonly breakdown: ScoreBreakdown;
  readonly roundCleared: boolean;
  readonly runEnded: boolean;
}

export class GameRuleError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "GameRuleError";
    this.code = code;
  }
}
