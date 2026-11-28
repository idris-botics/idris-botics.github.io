// The clock for every timer that counts towards getting out of a takeover: how long the close button runs away or stays hidden, the
// countdown at the bottom of a video, and the "uh oh" count while the page is put back. It stops while the sudo console is open over a
// takeover, and carries on from the same value: time with the console open is not counted. The video and the animations go on.
let heldAt: number | null = null
let lost = 0
const subs = new Set<() => void>()

export const escapeNow = (now: number = performance.now()): number => (heldAt ?? now) - lost
export const escapesHeld = (): boolean => heldAt !== null
export const onEscapeHold = (f: () => void): (() => void) => { subs.add(f); return () => { subs.delete(f) } }

/** Two things can stop it: the console open over a takeover, and the visitor being away (presence.ts). It runs when neither does. */
export type Holder = 'console' | 'away'
const holders = new Set<Holder>()

export function holdEscapes(on: boolean, now: number = performance.now(), who: Holder = 'console') {
  if (on) holders.add(who)
  else holders.delete(who)
  if (holders.size > 0 === (heldAt !== null)) return
  if (holders.size) heldAt = now
  else { lost += now - heldAt!; heldAt = null }
  subs.forEach((f) => f())
}

const LOOK_MS = 100
/** setTimeout on the escape clock. Returns the cancel function. */
export function escapeTimeout(f: () => void, ms: number): () => void {
  const due = escapeNow() + ms
  const id = window.setInterval(() => { if (escapeNow() >= due) { clearInterval(id); f() } }, LOOK_MS)
  return () => clearInterval(id)
}
/** setInterval on the escape clock. Returns the cancel function. */
export function escapeInterval(f: () => void, every: number): () => void {
  let due = escapeNow() + every
  const id = window.setInterval(() => { if (escapeNow() >= due) { due += every; f() } }, LOOK_MS)
  return () => clearInterval(id)
}
