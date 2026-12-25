/** The output dial's needle and how hot the dial runs. `share` is output ÷ goal and may pass 1. */

/** Half a turn is the goal. Up to this many goals the needle turns evenly, beyond it ever slower. */
const EVEN_UNTIL = 6;
const MAX_DEG = 360 * 12;

export function needleAngle(share: number): number {
  const even = Math.max(0, Math.min(EVEN_UNTIL, share)) * 180;
  // The bend has the slope of the even part, so the needle never jerks there.
  const beyond = share > EVEN_UNTIL ? 180 * EVEN_UNTIL * Math.log(share / EVEN_UNTIL) : 0;
  return Math.min(MAX_DEG, even + beyond);
}

/** Goals reached at which the dial gets worse: full, steaming, sparking, then burst and burst again. */
const HEAT_STEPS = [1, 1.5, 2, 3, 6, 12] as const;
/** From this heat on the glass is gone. */
export const DIAL_BURST = 4;

export const dialHeat = (share: number): number => HEAT_STEPS.filter((step) => share >= step).length;

/** The needle needs a little longer the further it has to run past the goal. */
export const overrunTime = (share: number): number => (share < 1.5 ? 0 : Math.min(900, 180 + needleAngle(share) * 0.4));

/** What a hand is worth against the goal: 0 a small one, 3 the whole goal at once, 5 many times over. */
const BLOW_STEPS = [0.25, 0.6, 1, 2.5, 6] as const;
export const blowTier = (total: number, target: number): number => BLOW_STEPS.filter((step) => total >= step * Math.max(1, target)).length;
