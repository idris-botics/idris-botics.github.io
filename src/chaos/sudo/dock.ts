// Where the console sits when it is opened over a takeover: a small window in a corner that leaves the takeover's picture, its close
// button and the countdown in view. No DOM here, so it can be unit tested; Sudo.tsx measures the page and asks.
import type { Corner } from '../gags'

export type Box = { left: number; top: number; width: number; height: number }
export type Spot = { corner: Corner; tight: boolean; left: number; top: number; width: number; height: number }

/** At least this much of the picture stays visible. */
export const KEEP_VISIBLE = 0.85
const EDGE = 10
const CORNERS: Corner[] = ['top-left', 'top-right', 'bottom-left', 'bottom-right']

const overlap = (a: Box, b: Box): number =>
  Math.max(0, Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left)) *
  Math.max(0, Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top))

/** The two sizes it may take: min(420px, 80vw) by 40vh, and a tighter one for when that would be in the way. */
export const dockSizes = (vw: number, vh: number) => [
  { tight: false, width: Math.min(420, vw * 0.8), height: vh * 0.4 },
  { tight: true, width: Math.min(320, vw * 0.8), height: vh * 0.32 },
]

export function spotAt(corner: Corner, size: { tight: boolean; width: number; height: number }, vw: number, vh: number, top: number): Spot {
  const left = corner.endsWith('left') ? EDGE : vw - size.width - EDGE
  const y = corner.startsWith('top') ? top + EDGE : vh - size.height - EDGE
  return { corner, tight: size.tight, left: Math.max(0, left), top: Math.max(top, y), width: size.width, height: size.height }
}

/** The share of the picture this spot hides, and how many things that must stay clear it touches. */
export function judge(spot: Box, focus: Box[], clear: Box[]): { hidden: number; blocks: number } {
  const all = focus.reduce((n, f) => n + f.width * f.height, 0)
  return {
    hidden: all ? focus.reduce((n, f) => n + overlap(spot, f), 0) / all : 0,
    blocks: clear.filter((c) => overlap(spot, c) > 0).length,
  }
}
const fits = (r: { hidden: number; blocks: number }) => r.blocks === 0 && r.hidden <= 1 - KEEP_VISIBLE

/**
 * `focus` is the picture; `clear` is what may never be covered (close buttons, the countdown, Restore order). The current spot is kept
 * while it still fits, so the window does not hop about; otherwise the preferred corner, then the others, then the same again tighter.
 * When nothing fits, the one in the way of least.
 */
export function chooseDock(o: { vw: number; vh: number; top: number; prefer: Corner; focus: Box[]; clear: Box[]; now?: Spot | null }): Spot {
  const sizes = dockSizes(o.vw, o.vh)
  if (o.now) {
    const size = sizes.find((s) => s.tight === o.now!.tight)!
    const same = spotAt(o.now.corner, size, o.vw, o.vh, o.top)
    if (fits(judge(same, o.focus, o.clear))) return same
  }
  const order = [o.prefer, ...CORNERS.filter((c) => c !== o.prefer)]
  const tried = sizes.flatMap((size) => order.map((c) => spotAt(c, size, o.vw, o.vh, o.top)))
  const judged = tried.map((s) => ({ s, r: judge(s, o.focus, o.clear) }))
  const good = judged.find((j) => fits(j.r))
  if (good) return good.s
  return judged.reduce((a, b) => (b.r.blocks * 10 + b.r.hidden < a.r.blocks * 10 + a.r.hidden ? b : a)).s
}
