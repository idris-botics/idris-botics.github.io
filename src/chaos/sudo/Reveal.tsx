import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import data from '../../content/jokes/sudo.json'
import Scout from '../../Scout'
import { sfx } from '../sfx'

type Lang = 'en' | 'ja'
const R = data.reveal
// when each part arrives (ms). With the beat before it starts, the whole thing is over inside 6 s.
const AT = { lines: [150, 650, 1150, 1850, 2400], stamp: 2950, robot: 3350, toast: 4300 }
const TOTAL = 5650
const OUT_MS = 220

function Typed({ text, still }: { text: string; still: boolean }) {
  const [n, setN] = useState(still ? text.length : 0)
  useEffect(() => {
    if (still) return
    const dur = Math.min(450, text.length * 25), t0 = performance.now()
    const id = window.setInterval(() => {
      const k = Math.min(text.length, Math.ceil(((performance.now() - t0) / dur) * text.length))
      setN(k)
      if (k >= text.length) clearInterval(id)
    }, 25)
    return () => clearInterval(id)
  }, [text, still])
  return <>{text.slice(0, n)}</>
}

/**
 * The moment "sudo estop" is earned: a terminal types the news, a stamp slams on it, the pet robot gives up on its warnings, the
 * achievement shows, and it all leaves by itself. Display only: there is nothing to type into. A tap or Escape skips it.
 */
export default function Reveal({ lang, onDone }: { lang: Lang; onDone: () => void }) {
  const [still] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [lines, setLines] = useState(0)
  const [stage, setStage] = useState(0) // 1 stamp, 2 robot, 3 toast
  const [leaving, setLeaving] = useState(false)
  const done = useRef(onDone)
  useEffect(() => { done.current = onDone }, [onDone])
  const out = useRef(0)
  const leave = useRef(() => {})
  useEffect(() => {
    leave.current = () => { if (out.current) return; setLeaving(true); out.current = window.setTimeout(() => done.current(), OUT_MS) }
    return () => clearTimeout(out.current)
  }, [])

  useEffect(() => {
    const ts: number[] = []
    const at = (ms: number, f: () => void) => { ts.push(window.setTimeout(f, ms)) }
    AT.lines.forEach((ms, i) => at(ms, () => { setLines(i + 1); sfx('tick') }))
    at(AT.stamp, () => { setStage(1); sfx('thud') })
    at(AT.robot, () => { setStage(2); sfx('fanfare') })
    at(AT.toast, () => { setStage(3); sfx('chime') })
    at(TOTAL - OUT_MS, () => leave.current())
    // Escape only skips the reveal: it must not also leave the warnings or Chaos
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !out.current) { e.preventDefault(); e.stopImmediatePropagation(); leave.current() } }
    addEventListener('keydown', key, true)
    return () => { ts.forEach(clearTimeout); removeEventListener('keydown', key, true) }
  }, [])

  // the screen underneath steps down out of the way while this is up, and comes back as it leaves
  useEffect(() => {
    const root = document.documentElement
    root.classList.toggle('sudo-revealing', !leaving)
    return () => root.classList.remove('sudo-revealing')
  }, [leaving])

  const confetti = Array.from({ length: 36 }, (_, i) => ({ x: (i * 41) % 100, d: 1.4 + ((i * 7) % 10) / 10, dl: ((i * 11) % 8) / 20, c: ['#ee6a4c', '#f2b441', '#9ed9cb', '#afcbea'][i % 4] }))
  return createPortal(
    <div className={leaving ? 'sudo-reveal leaving' : 'sudo-reveal'} lang={lang}>
      <p className="sr-only" role="status">{[...R.lines, R.stamp, R.robot, R.toast].map((l) => l[lang]).join(' ')}</p>
      {stage >= 1 && !still && (
        <div className="sr-confetti" aria-hidden="true">{confetti.map((c, i) => <i key={i} style={{ left: `${c.x}%`, background: c.c, animationDuration: `${c.d}s`, animationDelay: `${c.dl}s` }} />)}</div>
      )}
      {/* the tap that skips it is for it alone: no click stamp underneath */}
      <div className={`sr-stack${stage >= 1 && !still ? ' slam' : ''}`} onPointerDown={() => leave.current()} onClick={(e) => e.stopPropagation()} aria-hidden="true">
        <div className="sr-win">
          <div className="sr-bar"><i /><i /><i /><b>{data.ui.title[lang]}</b></div>
          <div className="sr-body">
            {R.lines.slice(0, lines).map((l, i) => <p key={i}><Typed text={l[lang]} still={still || i === 0} /></p>)}
          </div>
          {stage >= 1 && <div className="sr-stamp">{R.stamp[lang]}</div>}
        </div>
        {stage >= 2 && <div className="sr-robot"><Scout size={64} pose="salute" /><p>{R.robot[lang]}</p></div>}
        {stage >= 3 && <p className="sr-toast">★ {R.toast[lang]}</p>}
        <p className="sr-skip">{R.skip[lang]}</p>
      </div>
    </div>,
    document.body,
  )
}
