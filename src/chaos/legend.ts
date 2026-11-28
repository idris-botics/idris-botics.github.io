// The legendary line: a very rare gold comment from the pet robot (Narrators.tsx). It is luck while there is still anything else to
// find. Once it is the only achievement left on this device it comes far more often, so that nobody who has done everything else is
// kept from the full count (and Remix) for hours.
import { secretsFor } from './secretsRegistry'

/** The share of the robot's comments that are legendary: normally, and when it is the last one left. */
export const LEGEND_CHANCE = 0.005
export const LEGEND_LAST_CHANCE = 0.2
/** The share that are rare (no achievement), on top of the legendary ones. */
export const RARE_CHANCE = 0.03

export function legendChance(found: readonly string[], keyboard: boolean): number {
  const left = secretsFor(keyboard).filter((s) => !found.includes(s.ach))
  return left.length === 1 && left[0].ach === 'legend' ? LEGEND_LAST_CHANCE : LEGEND_CHANCE
}

/** Which kind of comment a roll between 0 and 1 gives. */
export const commentTier = (roll: number, legend: number): 'legendary' | 'rare' | 'normal' =>
  (roll < legend ? 'legendary' : roll < legend + RARE_CHANCE ? 'rare' : 'normal')
