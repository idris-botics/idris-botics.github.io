// The usage ledger's rules, with no DOM and no storage, so they can be unit tested. The stored part is `Pace` (a neutral name: it sits
// inside the saved progress record); what lasts only for a visit (repeats, the price multiplier) is `Visit`.
import { MIN_PAID, TOKENS } from './config'

export type Pace = {
  /** Balance, in points. */
  b: number
  /** When the balance was last brought up to date (ms since 1970). */
  at: number
  /** The local day of the last visit, YYYY-MM-DD. */
  d: string
  /** Everything that has already paid its "first". */
  s: string[]
  /** The highest warning given since the last refill: 0 none, 1 gentle, 2 firm, 3 limit. */
  w: number
}
export type Visit = { repeats: { at: number; amount: number }[]; repeated: number; mult: number; paidAt: number }

export const newVisit = (): Visit => ({ repeats: [], repeated: 0, mult: 1, paidAt: -Infinity })

const two = (n: number) => String(n).padStart(2, '0')
export const dayOf = (ms: number): string => { const d = new Date(ms); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}` }
const clamp = (b: number) => Math.max(0, Math.min(TOKENS.CAP, b))

/** A first visit. `already` are things that happened before the ledger existed: they pay nothing later. */
export const freshPace = (now: number, already: readonly string[] = []): Pace => ({ b: TOKENS.START, at: now, d: dayOf(now), s: [...new Set(already)], w: 0 })

/** A stored ledger, made safe; null when it is not one. */
export function readPace(raw: unknown): Pace | null {
  if (typeof raw !== 'object' || raw === null) return null
  const o = raw as Record<string, unknown>
  if (typeof o.b !== 'number' || !Number.isFinite(o.b) || typeof o.at !== 'number' || !Number.isFinite(o.at)) return null
  return {
    b: clamp(o.b), at: o.at,
    d: typeof o.d === 'string' ? o.d : '',
    s: Array.isArray(o.s) ? o.s.filter((x): x is string => typeof x === 'string').slice(0, 600) : [],
    w: typeof o.w === 'number' ? Math.max(0, Math.min(3, Math.round(o.w))) : 0,
  }
}

/** Adds what has come back by the wall clock. A clock that went backwards takes nothing and gives nothing. */
export function settle(p: Pace, now: number): Pace {
  const gone = now - p.at
  if (gone <= 0) return gone === 0 ? p : { ...p, at: now }
  return rearm({ ...p, at: now, b: clamp(p.b + (gone * TOKENS.CAP) / TOKENS.REFILL_MS) })
}

/** The first visit of a later day brings a little extra. */
export function welcome(p: Pace, now: number): Pace {
  const today = dayOf(now)
  if (today <= p.d) return p
  return rearm({ ...p, d: today, b: clamp(p.b + TOKENS.DAILY_WELCOME) })
}

/** Percent used, for the meter. 100 means nothing more can be paid. */
export function used(p: Pace): number {
  if (p.b < MIN_PAID) return 100
  return Math.max(0, Math.min(99, Math.round(100 - (p.b / TOKENS.CAP) * 100)))
}
export const atLimit = (p: Pace): boolean => p.b < MIN_PAID

/** Once the balance has recovered enough, the warnings can be given again. */
function rearm(p: Pace): Pace {
  return p.w && used(p) < TOKENS.WARN.rearm ? { ...p, w: 0 } : p
}

/** The warning that is now due, if any: only the highest one newly reached, and each once until the next refill. */
export function warningDue(p: Pace): { pace: Pace; level: 0 | 1 | 2 | 3 } {
  const u = used(p)
  const level = u >= TOKENS.WARN.limit ? 3 : u >= TOKENS.WARN.firm ? 2 : u >= TOKENS.WARN.gentle ? 1 : 0
  return level > p.w ? { pace: { ...p, w: level }, level } : { pace: p, level: 0 }
}

/** A "first": pays `amount` the first time this id is ever seen. `repeat` is true when it had been seen. */
export function earnFirst(p: Pace, id: string, amount: number): { pace: Pace; repeat: boolean } {
  if (p.s.includes(id)) return { pace: p, repeat: true }
  return { pace: rearm({ ...p, s: [...p.s, id], b: clamp(p.b + amount) }), repeat: false }
}

/** Something already seen: a very small amount, within the limits per minute and per visit. */
export function earnRepeat(p: Pace, v: Visit, now: number): { pace: Pace; visit: Visit } {
  const { repeat, repeatPerMinute, repeatPerVisit } = TOKENS.EARN
  const recent = v.repeats.filter((r) => now - r.at < 60_000)
  const minute = recent.reduce((n, r) => n + r.amount, 0)
  if (minute + repeat > repeatPerMinute + 1e-9 || v.repeated + repeat > repeatPerVisit + 1e-9) return { pace: p, visit: { ...v, repeats: recent } }
  return { pace: rearm({ ...p, b: clamp(p.b + repeat) }), visit: { ...v, repeats: [...recent, { at: now, amount: repeat }], repeated: v.repeated + repeat } }
}

// --- prices ----------------------------------------------------------------------------------------------------------------------------------
/** The multiplier on the next paid command's price. */
export function multiplier(v: Visit, now: number): number {
  const quiet = Math.floor(Math.max(0, now - v.paidAt) / TOKENS.ESCALATE_DECAY_EVERY_MS)
  return Math.max(1, v.mult - quiet * TOKENS.ESCALATE_DECAY)
}
export const price = (base: number, v: Visit, now: number): number => base * (base > 0 ? multiplier(v, now) : 0)
/** A paid command has run: the next one costs more. */
export const afterPaid = (v: Visit, now: number): Visit => ({ ...v, mult: Math.min(TOKENS.ESCALATE_MAX, multiplier(v, now) * TOKENS.ESCALATE), paidAt: now })

export const canPay = (p: Pace, amount: number): boolean => amount <= 0 || p.b + 1e-9 >= amount
/**
 * What a command actually takes, or null when it is refused. `cost` is today's price of what must be paid now, `base` its plain price.
 * For the smallest things (built-ins and guesses) the surcharge never refuses anyone who has the plain price: they take what is left.
 * Without that the surcharge could strand a few points that nothing can spend, and the limit would never be reached.
 */
export function payable(p: Pace, cost: number, base: number): number | null {
  if (canPay(p, cost)) return cost
  return base <= TOKENS.TIER.wrong && canPay(p, base) ? p.b : null
}
export const charge = (p: Pace, amount: number): Pace => ({ ...p, b: clamp(p.b - amount) })
