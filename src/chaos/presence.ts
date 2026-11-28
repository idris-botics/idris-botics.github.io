// Is the visitor here? "Away" is the tab hidden, or the window not the one being used: a visible but unfocused page counts too, since
// a browser only calls a page hidden when it is completely covered. While away, the videos pause, the sound stops, the countdowns stand
// still (escapeClock.ts) and an effect is not charged; all of it carries on where it was when the visitor comes back.
import { holdEscapes } from './escapeClock'

let away = false
const subs = new Set<(away: boolean) => void>()

export const isAway = (): boolean => away
export function onPresence(f: (away: boolean) => void): () => void {
  subs.add(f)
  return () => { subs.delete(f) }
}
export function setAway(next: boolean) {
  if (next === away) return
  away = next
  holdEscapes(next, undefined, 'away')
  subs.forEach((f) => f(next))
}

/** A timeout that only counts the time the visitor is here. Returns the cancel function. */
export function presentTimeout(f: () => void, ms: number): () => void {
  let left = ms
  let since = 0
  let id: ReturnType<typeof setTimeout> | undefined
  const run = () => { since = Date.now(); id = setTimeout(() => { off(); f() }, left) }
  const off = onPresence((gone) => {
    if (gone) { clearTimeout(id); left = Math.max(0, left - (Date.now() - since)) } else run()
  })
  if (!away) run()
  return () => { clearTimeout(id); off() }
}

if (typeof window !== 'undefined' && typeof document !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('blur', () => setAway(true))
  window.addEventListener('focus', () => setAway(document.hidden))
  document.addEventListener('visibilitychange', () => setAway(document.hidden || !document.hasFocus()))
}
