import { useEffect, useRef, useState } from 'react'
import data from '../content/jokes/sudo.json'
import { sfx } from './sfx'

type Lang = 'en' | 'ja'
const W = data.wipe
// the whole show, from Enter to everything back, is just under 6 s: the list and the 3-2-1, then the fall, then the page returns
const WIPE_AT = { item: 180, count: 1000, tick: 700, fall: 3100, putBack: 4900, done: 5750 }
const OUT_MS = 180

type Props = {
  lang: Lang
  /** Starts the page falling (the Moon's physics, with the header left alone so Restore order stays where it is). */
  startFall: () => void
  /** Puts every piece back. Safe to call when nothing has fallen. */
  endFall: () => void
  onFall: () => void
  onDone: (how: 'done' | 'cancelled' | 'stopped') => void
  /** Filled with the way to stop it from outside (a kill command, or the usage limit). */
  stopRef?: { current: ((why: 'kill' | 'tokens') => void) | null }
}

/**
 * "sudo rm -rf /", the pretend one. It deletes nothing: no storage, no network, no files. A list of silly things is "deleted", a countdown
 * runs beside a big CANCEL button that really cancels, then the pieces of the page drop, and a moment later they are all put back.
 * With reduced motion it is words only: nothing falls.
 */
export default function Wipe({ lang, startFall, endFall, onFall, onDone, stopRef }: Props) {
  const [still] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [items, setItems] = useState(0)
  const [count, setCount] = useState<number | null>(null)
  const [falling, setFalling] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const live = useRef({ startFall, endFall, onFall, onDone })
  useEffect(() => { live.current = { startFall, endFall, onFall, onDone } })
  const over = useRef(false)
  const timers = useRef<number[]>([])
  const finish = (how: 'done' | 'cancelled' | 'stopped') => {
    if (over.current) return
    over.current = true
    timers.current.forEach(clearTimeout)
    live.current.endFall() // the page starts coming back at once; the panel fades while it does
    setLeaving(true)
    timers.current = [window.setTimeout(() => live.current.onDone(how), OUT_MS)]
  }

  useEffect(() => {
    over.current = false
    const at = (ms: number, f: () => void) => { timers.current.push(window.setTimeout(f, ms)) }
    W.items.forEach((_, i) => at(i * WIPE_AT.item, () => { setItems(i + 1); sfx('tick') }))
    for (const [i, n] of [3, 2, 1].entries()) at(WIPE_AT.count + i * WIPE_AT.tick, () => { setCount(n); sfx('blip') })
    at(WIPE_AT.fall, () => { setCount(null); setFalling(true); live.current.onFall(); if (!still) live.current.startFall() })
    at(WIPE_AT.putBack, () => { if (!still) { live.current.endFall(); sfx('restore') } })
    at(WIPE_AT.done, () => finish('done'))
    // Escape cancels the pretend deletion, and only that: it does not also leave Chaos
    // while the sudo console is open over it, Escape belongs to the console
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.documentElement.classList.contains('sudo-open')) { e.preventDefault(); e.stopImmediatePropagation(); finish('cancelled') } }
    if (stopRef) stopRef.current = () => finish('stopped')
    addEventListener('keydown', key, true)
    return () => { timers.current.forEach(clearTimeout); timers.current = []; removeEventListener('keydown', key, true); if (!over.current) live.current.endFall() }
    // the show runs once
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div className={leaving ? 'wipe leaving' : 'wipe'} role="alertdialog" aria-label={W.label[lang]}>
      <p className="wipe-label">{W.label[lang]}</p>
      <div className="wipe-list" aria-live="polite">
        {W.items.slice(0, items).map((l) => <p key={l.en}>{l[lang]}</p>)}
        {falling && <p>{W.falling[lang]}</p>}
      </div>
      <div className="wipe-row">
        <strong className="wipe-count" aria-hidden="true">{count ?? (falling ? '0' : '')}</strong>
        <button className="wipe-cancel" autoFocus onClick={() => finish('cancelled')}>{W.cancel[lang]}</button>
      </div>
    </div>
  )
}
