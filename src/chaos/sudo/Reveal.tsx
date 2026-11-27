import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import data from '../../content/jokes/sudo.json'
import Scout from '../../Scout'
import { sfx } from '../sfx'

type Lang = 'en' | 'ja'
const R = data.reveal
// when each part arrives (ms)
const AT = { lines: [150, 650, 1150, 1850, 2400], stamp: 2950, robot: 3350, toast: 4300 }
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
 * The news that "sudo estop" has been earned, told once the visitor is inside Chaos: a terminal types it, a stamp slams on it, the pet
 * robot gives up on its warnings and the achievement shows. It then stays for as long as it takes to read, until OK (or Escape).
 */
export default function Reveal({ lang, onDone }: { lang: Lang; onDone: () => void }) {
  const [still] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [lines, setLines] = useState(0)
  const [stage, setStage] = useState(0) // 1 stamp, 2 robot, 3 toast and the OK button
  const [leaving, setLeaving] = useState(false)
  const done = useRef(onDone)
  useEffect(() => { done.current = onDone }, [onDone])
  const out = useRef(0)
  const box = useRef<HTMLDivElement>(null)
  const ok = useRef<HTMLButtonElement>(null)
  const leave = useCallback(() => {
    if (out.current) return
    setLeaving(true)
    out.current = window.setTimeout(() => done.current(), OUT_MS)
  }, [])
  useEffect(() => () => clearTimeout(out.current), [])

  useEffect(() => {
    const ts: number[] = []
    const at = (ms: number, f: () => void) => { ts.push(window.setTimeout(f, ms)) }
    AT.lines.forEach((ms, i) => at(ms, () => { setLines(i + 1); sfx('tick') }))
    at(AT.stamp, () => { setStage(1); sfx('thud') })
    at(AT.robot, () => { setStage(2); sfx('fanfare') })
    at(AT.toast, () => { setStage(3); sfx('chime') })
    return () => ts.forEach(clearTimeout)
  }, [])

  // while it is up the page's typed words hear nothing, focus stays here, and Escape closes only this
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null
    box.current?.focus({ preventScroll: true }) // not the button: a key still being typed must not close what has not been read
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); leave(); return }
      if (e.key === 'Tab') { e.preventDefault(); ok.current?.focus() }
      e.stopImmediatePropagation() // the browser's own handling (Enter on the focused button) still happens
    }
    addEventListener('keydown', key, true)
    return () => { removeEventListener('keydown', key, true); if (back?.isConnected && back !== document.body) back.focus({ preventScroll: true }) }
  }, [leave])
  useEffect(() => { if (stage === 3) ok.current?.focus({ preventScroll: true }) }, [stage])

  const confetti = Array.from({ length: 36 }, (_, i) => ({ x: (i * 41) % 100, d: 1.4 + ((i * 7) % 10) / 10, dl: ((i * 11) % 8) / 20, c: ['#ee6a4c', '#f2b441', '#9ed9cb', '#afcbea'][i % 4] }))
  return createPortal(
    // clicks stop here, so the page's click effects do not answer them
    <div className={leaving ? 'sudo-reveal leaving' : 'sudo-reveal'} lang={lang} onClick={(e) => e.stopPropagation()}>
      <div className="sr-dim" aria-hidden="true" />
      {stage >= 1 && !still && (
        <div className="sr-confetti" aria-hidden="true">{confetti.map((c, i) => <i key={i} style={{ left: `${c.x}%`, background: c.c, animationDuration: `${c.d}s`, animationDelay: `${c.dl}s` }} />)}</div>
      )}
      <div ref={box} className="sr-box" role="dialog" aria-modal="true" aria-label={R.toast[lang]} tabIndex={-1}>
        <p className="sr-only" role="status">{[...R.lines, R.stamp, R.robot, R.toast].map((l) => l[lang]).join(' ')}</p>
        <div className={`sr-stack${stage >= 1 && !still ? ' slam' : ''}`} aria-hidden="true">
          <div className="sr-win">
            <div className="sr-bar"><i /><i /><i /><b>{data.ui.title[lang]}</b></div>
            <div className="sr-body">
              {R.lines.slice(0, lines).map((l, i) => <p key={i}><Typed text={l[lang]} still={still || i === 0} /></p>)}
            </div>
            {stage >= 1 && <div className="sr-stamp">{R.stamp[lang]}</div>}
          </div>
          {/* these two keep their place before they arrive, so nothing already being read moves */}
          <div className={stage >= 2 ? 'sr-robot' : 'sr-robot sr-wait'}><Scout size={64} pose="salute" /><p>{R.robot[lang]}</p></div>
          <p className={stage >= 3 ? 'sr-toast' : 'sr-toast sr-wait'}>★ {R.toast[lang]}</p>
        </div>
        <button ref={ok} type="button" className={stage >= 3 ? 'btn sr-ok' : 'btn sr-ok sr-wait'} onClick={leave}>{R.ok[lang]}</button>
      </div>
    </div>,
    document.body,
  )
}
