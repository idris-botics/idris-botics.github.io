import { useCallback, useEffect, useRef, useState } from 'react'
import { Copy, Download, Mail, X } from 'lucide-react'
import Scout from '../../Scout'
import { links } from '../../content'
import { useStore } from '../../store'
import { sfx } from '../sfx'
import { claimBody, claimLink, claimSubject, expired, gmailLink, isSample, loadWish, markWishSeen, readableDay, sampleVoucher } from './voucher'
import { WISH_TEXT as T, type Lang } from './text'
import { certificateName, certificatePng, saveFile } from './certificate'
import './wish.css'

/** Whatever else owns the screen. A voucher that is due waits until all of it has gone, so the last secret's own effect is never cut short. */
const WAIT_FOR = [
  '.gate', '.intro', '.clip', '.rick', '.cena', '.omae', '.summon', '.coffee-brew', '.coffee-flood', '.cookie', '.cookie-storm', '.nani-storm',
  '.boom', '.crash', '.finale', '.remix-flush', '.pile-note', '.wait-note', '.blank-site', '.wipe', '.sudo-win', '.sudo-reveal',
  '.end-party', '.end-card', '.chaos-layer.barrel', 'html.all-visible', 'html.rolling', 'html.shake',
].join(', ')
const LOOK_MS = 150
/** The screen has to stay clear this long: some effects hand over to each other with a short gap, and the last chime wants a moment. */
const SETTLE_MS = 900
const LEAVE_MS = 180
/** After closing: a breath before whatever was waiting (Remix) starts. */
const BREATH_MS = 450

/**
 * The wish voucher (voucher.ts). Mounted by App while the store says one is due or has been asked for from the achievements list, so it can
 * appear even after the pet robot has thrown the visitor out of Chaos. Escape closes only the voucher.
 */
export default function Wish({ lang }: { lang: Lang }) {
  const why = useStore((s) => s.wish)
  const setWish = useStore((s) => s.setWish)
  const [voucher] = useState(() => (useStore.getState().wish === 'test' ? sampleVoucher() : loadWish()))
  const [up, setUp] = useState(false)
  const [phase, setPhase] = useState<'in' | 'leaving' | 'gone'>('in')
  const [note, setNote] = useState('')
  const card = useRef<HTMLDivElement>(null)
  const timers = useRef<number[]>([])
  useEffect(() => () => timers.current.forEach(clearTimeout), [])

  // due: wait for a clear screen. Asked for from the list: at once.
  const show = up || why === 'view' || why === 'test'
  useEffect(() => {
    if (!voucher) { setWish(null); return }
    if (show) return
    let since = 0
    const id = window.setInterval(() => {
      if (document.hidden || document.querySelector(WAIT_FOR)) { since = 0; return }
      since ||= performance.now()
      if (performance.now() - since < SETTLE_MS) return
      clearInterval(id)
      setUp(true)
      sfx('fanfare')
    }, LOOK_MS)
    return () => clearInterval(id)
  }, [voucher, show, setWish])

  const sample = !!voucher && isSample(voucher)
  const leaving = useRef(false)
  const close = useCallback(() => {
    if (leaving.current) return
    leaving.current = true
    setPhase('leaving')
    timers.current.push(window.setTimeout(() => {
      setPhase('gone')
      if (!sample) markWishSeen() // closing the sample must not count as having seen a real one
      timers.current.push(window.setTimeout(() => setWish(null), BREATH_MS))
    }, LEAVE_MS))
  }, [setWish, sample])

  // while it is up: the page's typed words hear nothing, Tab stays inside, Escape closes only this
  const open = !!voucher && show && phase !== 'gone'
  useEffect(() => {
    if (!open) return
    const root = document.documentElement
    root.classList.add('wish-open')
    const back = document.activeElement as HTMLElement | null
    card.current?.focus({ preventScroll: true }) // the card, not the claim button: a key still being typed must not open a mail program
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); close(); return }
      if (e.key === 'Tab') {
        const stops = [...(card.current?.querySelectorAll<HTMLElement>('a[href], button') ?? [])]
        const at = stops.indexOf(document.activeElement as HTMLElement)
        const next = at < 0 ? (e.shiftKey ? stops.length - 1 : 0) : (at + (e.shiftKey ? -1 : 1) + stops.length) % stops.length
        e.preventDefault(); stops[next]?.focus()
      }
      e.stopImmediatePropagation() // the browser's own handling (Enter on a button, Ctrl+C) still happens
    }
    addEventListener('keydown', key, true)
    return () => {
      root.classList.remove('wish-open')
      removeEventListener('keydown', key, true)
      if (back?.isConnected && back !== document.body) back.focus({ preventScroll: true })
    }
  }, [open, close])

  if (!voucher || !open) return null
  const over = expired(voucher)
  const email = links.email
  const fill = (s: string) => s.replace('{email}', email)
  const download = () => {
    certificatePng(voucher, email, lang).then((png) => { saveFile(png, certificateName(voucher)); setNote(T.saved[lang]) }, () => setNote(T.saveFailed[lang]))
  }
  const details = `To: ${email}\nSubject: ${claimSubject(voucher, lang)}\n\n${claimBody(voucher, lang)}`
  const copyThen = (done: string, failed: string) => {
    if (!navigator.clipboard) { setNote(fill(failed)); return }
    navigator.clipboard.writeText(details).then(() => setNote(fill(done)), () => setNote(fill(failed)))
  }
  const copy = () => copyThen(T.copied[lang], T.copyFailed[lang])
  // The link still asks for the mail app. A page cannot tell whether one opened, so it always leaves the visitor something to do if not
  const claimed = () => copyThen(T.nothingCopied[lang], T.nothingOpened[lang])
  // a button, not a link: the site's visit counter records the address of links that are pressed, and this one holds the code
  const gmail = () => { window.open(gmailLink(voucher, email, lang), '_blank', 'noopener,noreferrer') }

  return (
    // clicks stop here, so the page's click effects do not answer them
    <div className="wish" data-leaving={phase === 'leaving' || undefined} onClick={(e) => e.stopPropagation()}>
      <div className="wish-dim" aria-hidden="true" />
      <div ref={card} className="wish-card" role="dialog" aria-modal="true" aria-labelledby="wish-kicker" aria-describedby="wish-text" tabIndex={-1}>
        <button type="button" className="wish-x" onClick={close} aria-label={T.close[lang]}><X size={20} aria-hidden="true" /></button>
        {/* the certificate, on screen; "Download certificate" draws the same thing as a picture (certificate.ts) */}
        <div className="wish-scroll">
          <div className="wish-cert">
            <p className="wish-from">{T.from[lang]}</p>
            <p className="wish-kicker" id="wish-kicker">{T.kicker[lang]}</p>
            <p className="wish-text" id="wish-text">{T.text[lang]}</p>
            <div className="wish-stub">
              <p className="wish-label">{T.code[lang]}</p>
              <p className="wish-code">{voucher.code}</p>
              <dl className="wish-dates">
                <div><dt>{T.issued[lang]}</dt><dd>{readableDay(voucher.issued, lang)}</dd></div>
                <div><dt>{T.expires[lang]}</dt><dd>{readableDay(voucher.expires, lang)}</dd></div>
              </dl>
              {over && <p className="wish-stamp over">{T.expired[lang]}</p>}
              {sample && <p className="wish-stamp over">{T.sample[lang]}</p>}
            </div>
            <div className="wish-seal">
              <p className={`wish-stamp ${voucher.clean ? 'clean' : 'helped'}`}>{(voucher.clean ? T.clean : T.helped)[lang]}</p>
              <div className="wish-witness">
                <span className="wish-robot" aria-hidden="true"><Scout size={52} pose="salute" /></span>
                <p>{T.witness[lang]}</p>
              </div>
            </div>
            <p className="wish-to">{over ? T.expiredNote[lang] : fill(T.claimLine[lang])}</p>
            <p className="wish-fine">{T.fine[lang]}</p>
          </div>
        </div>
        <div className="wish-actions">
          {!over && <a className="btn primary wish-claim" onClick={claimed} href={claimLink(voucher, email, lang)}><Mail size={16} aria-hidden="true" /> {T.claim[lang]}</a>}
          <button type="button" className="btn wish-save" onClick={download}><Download size={16} aria-hidden="true" /> {T.download[lang]}</button>
        </div>
        {!over && (
          <div className="wish-other">
            <span>{T.noApp[lang]}</span>
            <button type="button" className="wish-copy wish-gmail" onClick={gmail}><Mail size={14} aria-hidden="true" /> {T.gmail[lang]}</button>
            <button type="button" className="wish-copy wish-details" onClick={copy}><Copy size={14} aria-hidden="true" /> {T.copy[lang]}</button>
          </div>
        )}
        <p className="wish-small wish-copied" role="status">{note}</p>
      </div>
    </div>
  )
}
