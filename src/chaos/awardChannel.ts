// How a part of the site outside the Chaos layer (the sudo console) gives an achievement to it. It is a plain module, not a window event: an
// event would let anyone award anything by typing one line into the browser's console.
type Give = (id: string) => void
const listeners = new Set<Give>()
export const giveAward: Give = (id) => listeners.forEach((f) => f(id))
export function onAward(f: Give): () => void {
  listeners.add(f)
  return () => { listeners.delete(f) }
}
