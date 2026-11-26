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
