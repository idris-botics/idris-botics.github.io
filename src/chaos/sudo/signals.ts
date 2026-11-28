// A tiny hand-over between the warning crawl (in the main bundle) and the sudo console (loaded on demand): the visitor reached the end
// of the crawl. It is held until the console's code has arrived, so a quick Proceed is never lost.
let pending = false
const subs = new Set<() => void>()

export function crawlSurvived() {
  if (!subs.size) { pending = true; return }
  subs.forEach((f) => f())
}
export function onCrawlSurvived(f: () => void): () => void {
  subs.add(f)
  if (pending) { pending = false; f() }
  return () => { subs.delete(f) }
}

// And the other way: "sudo estop" in the console asks the warning screens to let the visitor straight in. A module, not a window event:
// an event would let anyone skip the warnings by typing one line into the browser's tools.
const stops = new Set<() => void>()
export const engageEstop = () => stops.forEach((f) => f())
export function onEstop(f: () => void): () => void {
  stops.add(f)
  return () => { stops.delete(f) }
}
