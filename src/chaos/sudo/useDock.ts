// Measures the takeover on screen and keeps the docked console out of its way (dock.ts does the choosing).
import { useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { GAGS, dockFor, runningGags } from '../gags'
import { chooseDock, type Box, type Spot } from './dock'

/** Never covered: the ways out, the countdown, and Restore order. */
const KEEP_CLEAR = '.rick-x, .cena-x, .clip-x, .clip-tap, .clip-mute, .vid-count, .wipe-cancel, .pile-x, .site-header .chaos-btn'

const boxes = (selector: string): Box[] =>
  [...document.querySelectorAll(selector)].map((el) => el.getBoundingClientRect()).filter((r) => r.width > 0 && r.height > 0)

/** Where it sits. `glide` is false for the first place, which it simply appears in, and true for a move from there. */
export type Placed = Spot & { glide: boolean }

/** `moved` is set once the visitor has dragged the window: from then on it stays where they put it. */
export function useDock(active: boolean, moved: RefObject<boolean>): Placed | null {
  const [spot, setSpot] = useState<Placed | null>(null)
  const last = useRef<Spot | null>(null)
  useLayoutEffect(() => {
    if (!active) { last.current = null; setSpot(null); return }
    const place = () => {
      if (moved.current) return
      const on = runningGags().filter((g) => GAGS[g].takeover)
      if (!on.length && last.current) return // the takeover has ended: the window stays where it is until it is closed
      const header = Math.max(0, document.querySelector('.site-header')?.getBoundingClientRect().bottom ?? 0)
      const next = chooseDock({
        vw: document.documentElement.clientWidth, vh: innerHeight, top: header, prefer: on[0] ? dockFor(on[0]) : 'top-left',
        focus: on.flatMap((g) => boxes(GAGS[g].focus)), clear: boxes(KEEP_CLEAR), now: last.current,
      })
      const was = last.current
      if (!was || was.left !== next.left || was.top !== next.top || was.width !== next.width || was.height !== next.height) { last.current = next; setSpot({ ...next, glide: !!was }) }
    }
    place()
    const id = window.setInterval(place, 300) // pictures arrive, and a close button runs about
    addEventListener('resize', place)
    return () => { clearInterval(id); removeEventListener('resize', place) }
  }, [active, moved])
  return spot
}
