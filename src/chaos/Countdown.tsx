import { useEffect, useRef, useState } from 'react'
import { escapeNow, escapesHeld, onEscapeHold } from './escapeClock'

/** 83 seconds shown as 1:23. */
const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

const CAPTIONS: { en: string; ja: string }[] = [
  { en: 'this countdown is not suspicious at all', ja: 'このカウントダウンは全く怪しくありません' },
  { en: 'nothing happens at zero. probably.', ja: 'ゼロになっても何も起きません。たぶん。' },
  { en: 'please ignore the timer', ja: 'タイマーは気にしないでください' },
  { en: 'completely normal timer. carry on.', ja: 'ごく普通のタイマーです。続けてください。' },
]
const AT_ZERO = { en: 'see? nothing happened.', ja: 'ほら、何も起きなかったでしょう。' }
const PAUSED = { en: 'PAUSED', ja: '一時停止中' }

/**
 * The small countdown on the full-screen videos (Rick roll, John Cena, the cat, the other clips). Escape does nothing on those; the close button runs
 * away from the pointer (or is not there yet) until the countdown reaches zero, and from then on it is a normal close button. The countdown tries very
 * hard to look innocent, says "see? nothing happened." at zero, and goes away. It counts from the moment the video opens but only appears after `delay` seconds.
 */
export function Countdown({ seconds, lang, delay = 4 }: { seconds: number; lang: 'en' | 'ja'; delay?: number }) {
  const start = useRef(escapeNow())
  const [held, setHeld] = useState(escapesHeld) // the sudo console is open over this video: the clock has stopped
  const [left, setLeft] = useState(Math.ceil(seconds))
  const [cap, setCap] = useState(0)
  const [gone, setGone] = useState(false)
  const [shown, setShown] = useState(false) // it stays hidden for the first few seconds, so the video gets its surprise first
  useEffect(() => {
    const tick = () => {
      const t = (escapeNow() - start.current) / 1000
      setLeft(Math.max(0, Math.ceil(seconds - t)))
      setCap(Math.floor(t / 7) % CAPTIONS.length)
      if (t >= delay) setShown(true)
      if (t > seconds + 3.5) setGone(true)
    }
    tick()
    const id = window.setInterval(tick, 250)
    const off = onEscapeHold(() => { setHeld(escapesHeld()); tick() })
    return () => { clearInterval(id); off() }
  }, [seconds, delay])
  if (gone || (!shown && !held)) return null
  return (
    <div className={`${left <= 0 ? 'vid-count done' : left <= 10 ? 'vid-count hot' : 'vid-count'}${held ? ' held' : ''}`} role="timer" aria-live="off"
      aria-label={lang === 'en' ? `The close button starts working in ${left} seconds` : `あと${left}秒で閉じるボタンが使えるようになります`}>
      <span className="vc-clock" aria-hidden="true"><i className="vc-dot" />{clock(left)}</span>
      <span className="vc-cap" aria-hidden="true">{held ? <b className="vc-held">⏸ {PAUSED[lang]}</b> : left <= 0 ? AT_ZERO[lang] : CAPTIONS[cap][lang]}</span>
    </div>
  )
}
