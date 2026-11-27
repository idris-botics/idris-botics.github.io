// What each thing the console can do costs. No DOM, so it can be unit tested. The numbers are in config.ts; which tier a secret is in,
// and how many installments it has, is said by its registry entry.
import type { GagName } from '../gags'
import type { SecretEntry } from '../secretsRegistry'
import type { Action } from '../sudo/logic'
import { TOKENS } from './config'

export type Cost = { base: number; stages: number }
const once = (base: number): Cost => ({ base, stages: 1 })

/** An effect: the gag that will actually play (Remix may deal another than the word's own), or the secret's tier when it has none. */
export function effectCost(gag: GagName | undefined, entry?: SecretEntry): Cost {
  const own = gag ? TOKENS.EFFECT[gag] : undefined
  const at = gag ? TOKENS.STAGES_AT[gag] : undefined
  return { base: own ?? TOKENS.TIER[entry?.tokenTier ?? 'expensive'], stages: at ? at.length + 1 : entry?.stages ?? 1 }
}

/** The replies that are only a way to reach a person: never metered. */
const FREE_EGGS = new Set(['hire', 'cv'])

/** `!!` has no price of its own: it pays for what it repeats. */
export function costOf(a: Action, gag?: GagName): Cost {
  switch (a.k) {
    case 'empty': case 'repeat': return once(TOKENS.TIER.free)
    case 'builtin': return once(a.name === 'clear' || a.name === 'exit' ? TOKENS.TIER.free : TOKENS.TIER.builtin)
    case 'file': return once(TOKENS.TIER.builtin)
    case 'egg': return once(FREE_EGGS.has(a.egg) ? TOKENS.TIER.free : TOKENS.TIER.builtin)
    case 'locked': case 'unknown': return once(TOKENS.TIER.wrong)
    // asked wrongly, a kill command is only a reply
    case 'kill': return once(a.word ? TOKENS.TIER.cheap : TOKENS.TIER.builtin)
    case 'sandwich': return once(TOKENS.EFFECT.sandwich)
    case 'wipe': return effectCost('wipe')
    case 'secret': return a.entry.requiresUnlock ? once(TOKENS.TIER[a.entry.tokenTier ?? 'estop']) : effectCost(gag, a.entry)
  }
}
