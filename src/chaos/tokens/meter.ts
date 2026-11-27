// The usage ledger in the browser: read from the saved progress, brought up to date by the clock, paid from and added to. Only the sudo
// console and the earning watcher (earn.ts) use it, and both exist only on a device that has the console. Nothing here makes a request.
import { foundIds, progressReady, savedPace, storePace } from '../achievementsStore'
import { TOKENS } from './config'
import {
  afterPaid, atLimit, canPay, charge, earnFirst, earnRepeat, freshPace, newVisit, payable, price, settle, used, warningDue, welcome, type Pace, type Visit,
} from './ledger'

let visit: Visit = newVisit()
const subs = new Set<() => void>()
export const onMeter = (f: () => void): (() => void) => { subs.add(f); return () => { subs.delete(f) } }

/** The ledger as of now: the stored one plus what the clock and a new day have brought. Reading it writes nothing. */
export function paceNow(now: number = Date.now()): Pace {
  // before the first save, everything already found counts as seen: it was not earned under the limit, so it pays nothing later
  const stored = savedPace() ?? freshPace(now, foundIds().map((id) => `ach:${id}`))
  return welcome(settle(stored, now), now)
}
const commit = (p: Pace) => { storePace(p); subs.forEach((f) => f()) }

let ready: Promise<void> | null = null
/** Makes sure the ledger exists and is saved. It waits for the stored progress to be read back first, so nothing is written over it. */
export function startMeter(): Promise<void> {
  ready ??= progressReady.then(() => { commit(paceNow()) })
  return ready
}

export const usedNow = (): number => used(paceNow())
export const limitNow = (): boolean => atLimit(paceNow())

/** What a command of this base price costs right now (commands in quick succession cost more). */
export const quote = (base: number, now: number = Date.now()): number => price(base, visit, now)
export const affords = (amount: number): boolean => canPay(paceNow(), amount)
/** Takes `amount`. False, and nothing taken, when it cannot be paid. */
export function spend(amount: number): boolean {
  const p = paceNow()
  if (!canPay(p, amount)) return false
  commit(charge(p, amount))
  return true
}
/** Pays for a command: `cost` now, of plain price `base`. False when it is refused. */
export function spendFor(cost: number, base: number): boolean {
  const p = paceNow()
  const take = payable(p, cost, base)
  if (take === null) return false
  commit(charge(p, take))
  return true
}
/** A paid command has run: the next one costs more. */
export const markPaid = (now: number = Date.now()) => { visit = afterPaid(visit, now) }

/** A little for something already seen, within the limits. */
export function earnAgain(now: number = Date.now()) {
  const p = paceNow(now)
  const r = earnRepeat(p, visit, now)
  visit = r.visit
  if (r.pace !== p) commit(r.pace)
}
/** Pays `amount` the first time `id` is ever seen; after that it is a repeat. */
export function earn(id: string, amount: number) {
  const r = earnFirst(paceNow(), id, amount)
  if (r.repeat) earnAgain()
  else commit(r.pace)
}

/** The warning that is due now (1 gentle, 2 firm, 3 limit), marked as given; 0 when none is. */
export function takeWarning(): 0 | 1 | 2 | 3 {
  const w = warningDue(paceNow())
  if (w.level) commit(w.pace)
  return w.level
}

// test builds only: set the balance, so a test can reach any level without playing for an hour
if (import.meta.env.DEV || import.meta.env.MODE === 'e2e') {
  addEventListener('portfolio:test-pace', (e) => {
    const b = (e as CustomEvent<number>).detail
    visit = newVisit()
    commit({ ...paceNow(), b: Math.max(0, Math.min(TOKENS.CAP, b)), w: 0, at: Date.now() })
  })
}
