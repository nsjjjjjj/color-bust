import { hashSeed, nextRandom } from "./rng";
import type { JokerInstance, RunState } from "./types";

/** One in so many, for everything that is left to luck. */
export const ODDS = { luckyCoat: 3, jackpot: 3, flask: 3, professor: 4, boiler: 6 } as const;

/** Whether the roll called `key` comes up. The same key always gives the same answer in one hand. */
export type Luck = (key: string, oneIn: number) => boolean;

export const NO_LUCK: Luck = () => false;

export const oddsFactor = (jokers: readonly JokerInstance[]): number =>
  2 ** jokers.filter(({ jokerId }) => jokerId === "loaded-gear").length;

/** Rolls hang on the seed and on what was done so far, so a replay meets the same luck. */
export function luckOf({ seed, actionLog, jokers }: Pick<RunState, "seed" | "actionLog" | "jokers">): Luck {
  const factor = oddsFactor(jokers);
  return (key, oneIn) => nextRandom(hashSeed(`${seed}:${actionLog.length}:${key}`)).value < factor / oneIn;
}
