/**
 * Plays whole standard runs with two bots and prints win rate, the round where
 * runs end, and which hands carry the score.
 *
 *   npx tsx scripts/balance-sim.ts [runs per bot] [first seed]
 *   DECK=glass BOT=skilled npx tsx scripts/balance-sim.ts 60
 *
 * `skilled` weighs discards, arranges cards, and shops for its build. `casual`
 * plays the best hand it sees in the order dealt and buys what it can afford.
 */
import path from "node:path";
import { pathToFileURL } from "node:url";
import type * as Game from "../lib/game";
import type { GameCard, HandType, RunState } from "../lib/game";

type Engine = typeof Game;
type Bot = "skilled" | "casual";

const root = process.env.GAME_ROOT ?? path.resolve(import.meta.dirname, "../lib/game");
const load = (name: string) => import(pathToFileURL(path.join(root, name)).href);

const G = (await load("index.ts")) as Engine;
const { calculateHandScore } = (await load("scoring.ts")) as typeof import("../lib/game/scoring");

/** Engines before reactions gain nothing from trying card orders. */
const HAS_REACTIONS = "reactionsFor" in G;

/** Share of a hand's score that its reactions and chain bonus added. */
function reactionShare(b: Game.ScoreBreakdown): number {
  const effects = b.appliedReactions ?? [];
  const chips = effects.reduce((sum, effect) => sum + (effect.chips ?? 0), 0);
  const factor = effects.reduce((product, effect) => product * (effect.xMultiplier ?? 1), 1);
  return 1 - (b.chips - chips) / b.chips / factor;
}

/** Bot decisions use their own random stream so they never disturb the run. */
function stream(seed: string) {
  let state = G.hashSeed(seed);
  return () => {
    const roll = G.nextRandom(state);
    state = roll.nextState;
    return roll.value;
  };
}

const SUBSETS: Record<number, number[][]> = {};
function subsets(size: number): number[][] {
  return (SUBSETS[size] ??= Array.from({ length: 2 ** size - 1 }, (_, mask) =>
    Array.from({ length: size }, (_, i) => i).filter((i) => ((mask + 1) >> i) & 1),
  ).filter((pick) => pick.length <= 5));
}

const cheapScore = (cards: readonly GameCard[], state: RunState): number => {
  const hand = G.evaluateHand(cards);
  const rule = G.HAND_RULES[hand.type];
  const level = state.handLevels[hand.type] - 1;
  const chips = cards.reduce((sum, card) => sum + (hand.scoringCardIds.includes(card.id) ? card.rank + 1 : 0), 0);
  return (rule.baseChips + rule.chipsPerLevel * level + chips) * (rule.baseMultiplier + rule.multiplierPerLevel * level);
};

function bestCheap(hand: readonly GameCard[], state: RunState): number {
  let best = 0;
  for (const pick of subsets(hand.length)) best = Math.max(best, cheapScore(pick.map((i) => hand[i]), state));
  return best;
}

function permutations<T>(items: readonly T[]): T[][] {
  if (items.length < 2) return [[...items]];
  return items.flatMap((item, i) => permutations([...items.slice(0, i), ...items.slice(i + 1)]).map((rest) => [item, ...rest]));
}

interface Play {
  cards: GameCard[];
  score: number;
}

export function bestPlay(state: RunState, bot: Bot, width = 10): Play {
  const total = (cards: readonly GameCard[]) => calculateHandScore(state, cards).breakdown.total;
  const ranked = subsets(state.hand.length)
    .map((pick) => pick.map((i) => state.hand[i]))
    .map((cards) => ({ cards, cheap: cheapScore(cards, state) }))
    .sort((a, b) => b.cheap - a.cheap)
    .slice(0, bot === "skilled" ? width * 4 : width * 2)
    .map(({ cards }) => ({ cards, score: total(cards) }))
    .sort((a, b) => b.score - a.score);
  if (bot === "casual" || !HAS_REACTIONS) return ranked[0];
  let best = ranked[0];
  for (const play of ranked.slice(0, 3)) {
    if (new Set(play.cards.map((card) => card.color)).size < 2) continue;
    for (const cards of permutations(play.cards)) {
      const score = total(cards);
      if (score > best.score) best = { cards, score };
    }
  }
  return best;
}

/** Cards worth keeping: same colour, same rank, or part of one straight. */
function keepPlans(hand: readonly GameCard[]): GameCard[][] {
  const plans: GameCard[][] = [];
  for (const color of G.CARD_COLORS) plans.push(hand.filter((card) => card.color === color));
  const counts = new Map<number, number>();
  hand.forEach((card) => counts.set(card.rank, (counts.get(card.rank) ?? 0) + 1));
  plans.push(hand.filter((card) => (counts.get(card.rank) ?? 0) > 1));
  for (let low = 0; low <= 5; low += 1) {
    const seen = new Set<number>();
    plans.push(hand.filter((card) => card.rank >= low && card.rank < low + 5 && !seen.has(card.rank) && seen.add(card.rank)));
  }
  return plans.filter((plan) => plan.length >= 2 && plan.length < hand.length);
}

function chooseDiscard(state: RunState, bot: Bot, random: () => number): string[] | null {
  const pool = [...state.drawPile];
  let best = bestCheap(state.hand, state) * (bot === "skilled" ? 1.08 : 1.35);
  let choice: string[] | null = null;
  const samples = bot === "skilled" ? 8 : 3;
  for (const plan of keepPlans(state.hand)) {
    const kept = new Set(plan.map((card) => card.id));
    const out = state.hand.filter((card) => !kept.has(card.id)).sort((a, b) => a.rank - b.rank).slice(0, 5);
    if (pool.length < out.length) continue;
    const base = state.hand.filter((card) => !out.includes(card));
    let sum = 0;
    for (let i = 0; i < samples; i += 1) {
      const drawn = new Set<number>();
      while (drawn.size < out.length) drawn.add(Math.floor(random() * pool.length));
      sum += bestCheap([...base, ...[...drawn].map((index) => pool[index])], state);
    }
    if (sum / samples > best) {
      best = sum / samples;
      choice = out.map((card) => card.id);
    }
  }
  return choice;
}

/** Mean score of the best plays over a few fresh hands from the current deck. */
function buildStrength(state: RunState, deals: readonly (readonly GameCard[])[]): number {
  let sum = 0;
  for (const hand of deals) {
    const probe = { ...state, hand, handsLeft: 2, charged: [] } as RunState;
    sum += bestPlay(probe, "casual", 5).score;
  }
  return sum / deals.length;
}

/** Offers looked at with the money to buy them, by kind; printed with TALLY=1. */
const tally: Record<string, number> = {};

function shop(state: RunState, bot: Bot, random: () => number): RunState {
  let run = state;
  for (let visit = 0; visit < (bot === "skilled" ? 3 : 1); visit += 1) {
    const deck = run.deck ?? [];
    const deals = Array.from({ length: 5 }, () => {
      const picked = new Set<number>();
      while (picked.size < 8) picked.add(Math.floor(random() * deck.length));
      return [...picked].map((index) => deck[index]);
    });
    const now = buildStrength(run, deals);
    const favourite = Object.entries(run.stats.handTypeCounts ?? {}).sort((a, b) => b[1] - a[1])[0]?.[0];
    for (const offer of [...run.shop!.offers]) {
      if (offer.price > run.coins) continue;
      try {
        if (offer.kind === "joker") {
          const mod = { instanceId: "probe", jokerId: offer.jokerId, acquiredRound: 0, selectedColor: "red" as const };
          const value = (mods: RunState["jokers"]) => buildStrength({ ...run, jokers: mods }, deals);
          if (run.jokers.length < G.rulesOf(run).coreSlots) {
            if (bot === "casual" || value([...run.jokers, mod]) > now * 1.05) run = G.buyJoker(run, offer.id);
          } else if (bot === "skilled") {
            const swaps = run.jokers.map((old) => ({ old, score: value([...run.jokers.filter((m) => m !== old), mod]) }));
            const swap = swaps.sort((a, b) => b.score - a.score)[0];
            if (swap.score > now * 1.15) run = G.buyJoker(G.sellJoker(run, swap.old.instanceId), offer.id);
          }
        } else if (offer.kind === "catalyst") {
          run = G.buyCatalyst(run, offer.id);
        } else if (offer.kind === "hand-upgrade" && (bot === "casual" ? random() < 0.5 : offer.handType === favourite || ["flush", "straight", "two-pair", "full-house"].includes(offer.handType))) {
          run = G.buyHandUpgrade(run, offer.id);
        } else if (offer.kind === "voucher") {
          // A skilled player installs early; a casual one only with money to spare.
          if (bot === "skilled" || run.coins >= offer.price + 6) run = G.buyVoucher(run, offer.id);
        } else if (offer.kind === "deck-work" && ["charge", "amplify", "clone"].includes(offer.work)) {
          const target = [...(run.deck ?? [])].filter((card) => !card.enhancement).sort((a, b) => b.rank - a.rank)[0];
          if (target) run = G.buyDeckWork(run, offer.id, target.id);
        } else if (offer.kind === "card-pack") {
          run = G.buyCardPack(run, offer.id);
          const { choices, pickCount } = run.packOpening!;
          const target = [...(run.deck ?? [])].filter((card) => !card.enhancement).sort((a, b) => b.rank - a.rank)[0];
          const liked = [favourite, "two-pair", "full-house", "straight", "flush"];
          const rank = (c: Game.PackChoice) => (c.kind === "pattern" && liked.includes(c.handType) ? liked.indexOf(c.handType) : 9);
          const picks = bot === "skilled" ? [...choices].sort((a, b) => rank(a) - rank(b)) : choices;
          run = G.takePackChoices(run, picks.slice(0, pickCount).map((c) => c.id), choices[0].kind === "upgrade" ? target.id : undefined);
        }
        tally[offer.kind] = (tally[offer.kind] ?? 0) + 1;
      } catch (error) {
        if (!(error instanceof G.GameRuleError)) throw error;
        if (run.packOpening) throw error;
      }
    }
    if (visit < 2 && bot === "skilled" && run.coins >= run.shop!.rerollCost + 6) run = G.rerollShop(run);
    else break;
  }
  return run;
}

/** Uses the first held catalyst that works right now, picking obvious targets. */
function spendOne(run: RunState, play: Play): RunState | null {
  for (const id of run.catalysts) {
    const { boost, targets, coating } = G.CATALYSTS[id];
    if (coating) continue;
    let cards: readonly GameCard[] = [];
    if (id === "echo-chamber") cards = play.cards.slice(0, 1);
    else if (targets) {
      const suits = G.CARD_COLORS.map((color) => run.hand.filter((card) => card.color === color)).sort((a, b) => b.length - a.length);
      cards = [suits[0][0], ...suits.slice(1).flat().slice(0, Math.max(1, 5 - suits[0].length))].slice(0, targets.max);
    } else if (boost && run.handsLeft > 2) continue;
    if (!G.catalystBlock(run, id, cards.length)) return G.spendCatalyst(run, id, cards.map((card) => card.id));
  }
  return null;
}

/** Cards for a catalyst that changes the run for good, or null when it should wait. */
function forgeTargets(run: RunState, id: Game.CatalystId): readonly GameCard[] | null {
  const byRank = [...run.hand].sort((a, b) => b.rank - a.rank);
  const suits = G.CARD_COLORS.map((color) => run.hand.filter((card) => card.color === color)).sort((a, b) => b.length - a.length);
  const { enhancement, anywhere, targets } = G.CATALYSTS[id];
  if (enhancement) return byRank.filter((card) => !card.enhancement).slice(0, targets!.max);
  if (id === "gold-press") return run.coins >= 8 ? [] : null;
  if (anywhere || id === "purge-bomb") return [];
  if (id === "furnace-door") return byRank.filter(({ rank }) => rank > 0).slice(-2);
  if (id === "pressure-valve") return byRank.filter(({ rank }) => rank < 9).slice(0, 2);
  if (id === "mold-press") return [byRank[0], byRank[byRank.length - 1]];
  if (id === "element-bath") return run.coins < 8 ? [suits[0][0]] : null;
  return null;
}

/** Paints a held coating onto a sensible hand card as soon as the round allows. */
function coatOne(run: RunState): RunState | null {
  const order = [...run.hand].filter((card) => !card.coating).sort((a, b) => b.rank - a.rank);
  for (const id of run.catalysts) {
    const { coating } = G.CATALYSTS[id];
    const cards = forgeTargets(run, id);
    if (cards && !G.catalystBlock(run, id, cards.length)) return G.spendCatalyst(run, id, cards.map((card) => card.id));
    if (!coating) continue;
    const target = G.COATINGS[coating].moment === "burn" || G.COATINGS[coating].moment === "play" ? order[0] : order.at(-1);
    if (target) return G.spendCatalyst(run, id, [target.id]);
  }
  return null;
}

interface Log {
  byStage: Record<number, [number, number]>;
  hands: Partial<Record<HandType, number>>;
  /** Per stage: rounds paid, then the sums of each source and what was held before and after the counter. */
  money: Record<number, Record<string, number>>;
}

/** `watch` sees every table right before a hand is played. */
export function playRun(seed: string, bot: Bot, log: Log, watch?: (run: RunState) => void) {
  const random = stream(`${seed}:${bot}`);
  let run: RunState = G.startRound(G.createPlayableRun("standard", seed, { deckId: process.env.DECK as Game.DeckId, heat: Number(process.env.HEAT ?? 0), guided: Boolean(process.env.GUIDED) }));
  while (run.phase !== "won" && run.phase !== "lost") {
    if (run.starterModChoices?.length && run.phase === "playing") {
      run = G.chooseStarterMod(run, run.starterModChoices[Math.floor(random() * 3)]);
      continue;
    }
    if (run.phase === "reward") {
      const { baseCoins, handBonus, reserveBonus, modIncome, overflow, total } = run.pendingReward!;
      const seen = (log.money[run.ante] ??= {});
      const paid = { rounds: 1, base: baseCoins, hands: handBonus, reserve: reserveBonus, cores: modIncome, overflow: overflow?.length ?? 0, total };
      for (const [key, value] of Object.entries(paid)) seen[key] = (seen[key] ?? 0) + value;
      run = G.claimRoundReward(run, process.env.NO_TROPHY ? "none" : "trophy");
      seen.held = (seen.held ?? 0) + run.coins;
      continue;
    }
    if (run.phase === "shop") {
      const { ante } = run;
      run = shop(run, bot, random);
      log.money[ante].left = (log.money[ante].left ?? 0) + run.coins;
      run = G.nextRound(run);
      continue;
    }
    const coated = "COATINGS" in G ? coatOne(run) : null;
    if (coated) {
      run = coated;
      continue;
    }
    const play = bestPlay(run, bot);
    const needed = run.target - run.score;
    if (play.score < needed && run.discardsLeft > 0 && play.score * run.handsLeft < needed * 1.4) {
      const out = chooseDiscard(run, bot, random);
      if (out) {
        run = G.discardCards(run, out);
        continue;
      }
    }
    // Behind the goal and out of discards worth making: spend a catalyst.
    if (play.score * run.handsLeft < needed * (bot === "skilled" ? 1 : 0.8) || (run.handsLeft === 1 && play.score < needed)) {
      const used = spendOne(run, play);
      if (used) {
        run = used;
        continue;
      }
    }
    watch?.(run);
    const stage = run.ante;
    const result = G.playHand(run, play.cards.map((card) => card.id));
    const b = result.breakdown;
    log.hands[b.handType] = (log.hands[b.handType] ?? 0) + 1;
    if (HAS_REACTIONS) {
      const entry = (log.byStage[stage] ??= [0, 0]);
      entry[0] += b.total * reactionShare(b);
      entry[1] += b.total;
    }
    run = result.state;
  }
  return run;
}

if (process.argv[1]?.endsWith("balance-sim.ts")) {
  const runs = Number(process.argv[2] ?? 200);
  const first = Number(process.argv[3] ?? 0);
  const bots = (process.env.BOT ? [process.env.BOT] : ["skilled", "casual"]) as Bot[];
  for (const bot of bots) {
    const log: Log = { byStage: {}, hands: {}, money: {} };
    const ends: Record<string, number> = {};
    const cores: Record<string, [number, number]> = {};
    const bosses: Record<string, [number, number]> = {};
    let won = 0;
    for (let i = first; i < first + runs; i += 1) {
      const run = playRun(`sim-${i}`, bot, log);
      for (let stage = 1; stage <= run.ante; stage += 1) {
        const tally = (bosses[G.bossForStage(run, stage).bossId] ??= [0, 0]);
        if (stage < run.ante || run.phase === "won" || run.round === "boss") tally[1] += 1;
        if (stage === run.ante && run.phase === "lost" && run.round === "boss") tally[0] += 1;
      }
      for (const { jokerId } of run.jokers) {
        const entry = (cores[jokerId] ??= [0, 0]);
        entry[0] += Number(run.phase === "won");
        entry[1] += 1;
      }
      if (run.phase === "won") won += 1;
      else {
        const place = `${run.ante}${{ small: "s", surge: "u", big: "b", boss: "B" }[run.round]}`;
        ends[place] = (ends[place] ?? 0) + 1;
      }
    }
    const played = Object.values(log.hands).reduce((a, b) => a + b, 0);
    console.log(JSON.stringify({
      bot, runs, winPct: +((won / runs) * 100).toFixed(1),
      bossLossPct: Object.fromEntries(Object.entries(bosses).map(([id, [lost, met]]) => [id, `${Math.round((lost / Math.max(1, met)) * 100)}/${met}`])),
      lostAt: Object.fromEntries(Object.entries(ends).sort()),
      hands: Object.fromEntries(Object.entries(log.hands).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, Math.round((v / played) * 100)])),
      ...(process.env.MONEY ? { perRound: Object.fromEntries(Object.entries(log.money).map(([stage, { rounds, ...sums }]) => [stage, Object.fromEntries(Object.entries(sums).map(([key, sum]) => [key, +(sum / rounds).toFixed(1)]))])) } : {}),
      ...(process.env.CORES ? { cores } : {}),
      ...(process.env.TALLY ? { tally } : {}),
      ...(Object.keys(log.byStage).length ? { reactionPct: Object.fromEntries(Object.entries(log.byStage).map(([k, [r, t]]) => [k, +((r / t) * 100).toFixed(1)])) } : {}),
    }));
  }
}
