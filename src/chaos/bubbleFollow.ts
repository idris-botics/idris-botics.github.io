// The pet robot's speech bubble stays with the robot. At home (bottom right) the bubble sits where the stylesheet puts it; when the robot
// goes anywhere else (across the screen after coffee, over to the cookies), the bubble goes too, with its tail still pointing at it:
// above the robot if there is room, under it if not, and mirrored when the robot is near the left edge.
export type Box = { left: number; top: number; right: number; bottom: number }
/** `tailShift` is how far the tail slides sideways from its usual place, to stay over the robot when the bubble cannot move further. */
export type Spot = { left: number; top: number; flipX: boolean; below: boolean; tailShift: number }

/** How far in from the bubble's side its tail tip is (chaos.css, .toast::after). */
export const TAIL_IN = 40
const GAP = 16 // the tail's height and a little air
const EDGE = 8

/** Where a bubble of this size goes for a robot that is here. */
export function placeBubble(robot: Box, size: { w: number; h: number }, screen: { w: number; h: number }): Spot {
  const cx = (robot.left + robot.right) / 2
  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(Math.max(lo, hi), v))
  // the tail is on the right unless the bubble would then leave the screen on the left
  const flipX = cx + TAIL_IN - size.w < EDGE
  const left = clamp(flipX ? cx - TAIL_IN : cx + TAIL_IN - size.w, EDGE, screen.w - EDGE - size.w)
  const below = robot.top - GAP - size.h < EDGE
  const top = clamp(below ? robot.bottom + GAP : robot.top - GAP - size.h, EDGE, screen.h - EDGE - size.h)
  // a wide bubble on a narrow screen stops at the edge while the robot goes on: the tail goes on with it, as far as the bubble's corners
  const usual = flipX ? TAIL_IN : size.w - TAIL_IN
  const tailShift = clamp(cx - left, TAIL_IN, size.w - TAIL_IN) - usual
  return { left, top, flipX, below, tailShift }
}

const HOME_SLACK = 24

/**
 * Runs for as long as the Chaos layer does. `dock` is the robot; the bubble is whatever `.toast` is on screen. Returns the stop function.
 */
export function followRobot(dock: HTMLElement): () => void {
  let raf = 0, shown: HTMLElement | null = null, tx = 0, ty = 0
  const frame = () => {
    raf = requestAnimationFrame(frame)
    const toast = document.querySelector<HTMLElement>('.toast')
    if (toast !== shown) { shown = toast; tx = 0; ty = 0 }
    if (!toast) return
    const r = dock.getBoundingClientRect()
    // home is where the stylesheet puts the dock: its offsets ignore the transforms that move it about
    const homeX = dock.offsetLeft + dock.offsetWidth / 2, homeY = dock.offsetTop + dock.offsetHeight
    const away = Math.abs((r.left + r.right) / 2 - homeX) > HOME_SLACK || Math.abs(r.bottom - homeY) > HOME_SLACK
    let nx = 0, ny = 0, flipX = false, below = false, tail = 0
    if (away) {
      // offsetWidth and offsetHeight do not change with the entrance animation or the translate
      const natural = { left: toast.offsetLeft, top: toast.offsetTop }
      const spot = placeBubble(r, { w: toast.offsetWidth, h: toast.offsetHeight }, { w: document.documentElement.clientWidth, h: innerHeight })
      nx = spot.left - natural.left; ny = spot.top - natural.top; flipX = spot.flipX; below = spot.below; tail = spot.tailShift
    }
    if (Math.abs(nx - tx) > 0.4 || Math.abs(ny - ty) > 0.4) { tx = nx; ty = ny; toast.style.translate = nx || ny ? `${nx.toFixed(1)}px ${ny.toFixed(1)}px` : '' }
    toast.classList.toggle('tail-left', flipX)
    toast.classList.toggle('tail-top', below)
    toast.style.setProperty('--tail-shift', `${tail.toFixed(1)}px`)
  }
  raf = requestAnimationFrame(frame)
  return () => { cancelAnimationFrame(raf); if (shown) { shown.style.translate = ''; shown.style.removeProperty('--tail-shift'); shown.classList.remove('tail-left', 'tail-top') } }
}
