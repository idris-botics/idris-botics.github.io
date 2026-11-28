// The sudo console. Mounted only while the Chaos warning screens or Chaos itself are up, and it does something only on a device with a
// keyboard. It opens when "sudo" is typed anywhere outside a text box; there is no button for it. Typing the hidden words straight on the
// page works exactly as it always did: this is the other, stronger way to run them.
import { useCallback, useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import './sudo.css'
import data from '../../content/jokes/sudo.json'
import usage from '../../content/jokes/usage.json'
import hints from '../../content/jokes/hints.json'
import { links } from '../../content'
import { isKeyboardDevice } from '../device'
import { foundIds, recordAchievement } from '../achievementsStore'
import { giveAward } from '../awardChannel'
import { commandSecrets, foundFor, totalFor, type SecretEntry } from '../secretsRegistry'
import { sfx } from '../sfx'
import { GAGS, abortGag, expectGag, gagForWord, onGagStart, onGagsChange, runningGags, type GagName } from '../gags'
import { holdEscapes } from '../escapeClock'
import { TOKENS, TOKEN_METER_VISIBLE } from '../tokens/config'
import { costOf, type Cost } from '../tokens/cost'
import { chargeRest } from '../tokens/stages'
import { limitNow, markPaid, quote, spend, spendFor, startMeter, takeWarning } from '../tokens/meter'
import Meter from './Meter'
import { cut, paintOutput, paintPrompt, paintTyped, type Paint, type Piece, type Verdict } from './highlight'
import { useDock } from './useDock'
import Scout from '../../Scout'
import Reveal from './Reveal'
import Sandwich from './Sandwich'
import { engageEstop, onCrawlSurvived } from './signals'
import { estopUnlocked, noteSudoUse, unlockEstop, revealDue, revealSeen } from './state'
import {
  PROMPT, complete, createBags, createHistory, distance, joinPageSudo, keepLast, manPage, resolve, typeDuration, typesInstantly, type Action,
} from './logic'

type Lang = 'en' | 'ja'
type L = { en: string; ja: string }
type Kind = 'in' | 'out' | 'robot' | 'man' | 'head' | 'row' | 'indent' | 'snack'
type Line = { id: number; kind: Kind; text: string; typed: boolean; quick?: boolean; paint?: Paint; verdict?: Verdict }

// This visit's console: it keeps its history while the window is closed, and across Restore order. Nothing is stored.
const visit = {
  lines: [] as Line[], history: createHistory(), welcomed: false, nudged: -60000, nextId: 1, refused: 0, echoed: new Set<number>(),
  draft: '', // a line half typed when a takeover closed the window: it is there again next time
  turnedAway: 0, // refusals in a row with nothing left
  ranOut: 0, // effects stopped for want of usage
  kills: 0,
  asked: null as Line | null, // the typed line being answered, which gets the verdict's colour
  /** The effect the console has just asked for, and the size of each installment still to be paid for it. */
  pending: null as { gag: GagName; step: number } | null,
}
const draw = createBags()
const P = data as unknown as {
  welcome: L[]; help: L[]; errors: L[]; warm: L[]; refusals: L[]; asides: L[]; bugs: L[]; exit: L[]; repeat: L[]; teach: L
  msg: Record<string, L>; estop: Record<string, L>; results: Record<string, L>; man: Record<string, L>; eggs: Record<string, L>
  sandwich: { grant: L; ate: L[]; label: L }; ui: Record<string, L>
}
const WARM = hints.wrong.warm as L[]
const U = usage
const FAKE = usage.fake as Record<string, L>

const TYPED_BY_HAND = '.sudo-win input'
// including the page itself while it is falling or spinning, before anything has covered it
const OVERLAYS = '.clip, .rick, .cena, .omae, .summon, .coffee-flood, .coffee-brew, .remix-flush, .pile-note, .wait-note, .blank-site, .wipe, .wish, html.all-visible, html.rolling'
const RUN_DELAY = 1000 // the window leaves a second after a hidden word, so the effect has the page to itself
const READ_MS = 2400 // longer when a usage warning has just been printed with it, so that it can be read
const QUICK_MS = 520 // its one-line result types faster than the rest, so there is time to read it before the window goes
const LEAVE_MS = 180 // the window's way out; the effect starts only when it has gone
const BREATH_MS = 60
/** The first-time news about estop waits for all of these to be gone, then for a short quiet moment. */
const REVEAL_WAITS = `.gate, .intro, .end-party, .end-card, .wish, .sudo-win, .cookie, .page, html.shake, ${OVERLAYS}`
const REVEAL_SETTLE = 500
/** At least this long between two "that needs sudo" lines. */
const NUDGE_GAP = 9000

type Where = 'notice' | 'crawl' | 'questions' | 'caught' | 'chaos'
/** Where the visitor is standing, read from the page: the warning screens are not part of this component. */
function where(): Where {
  const gate = document.querySelector('.gate')
  if (!gate) return 'chaos'
  if (gate.classList.contains('pro')) return 'notice'
  const crawl = gate.querySelector('.crawl')
  return crawl ? 'crawl' : gate.querySelector('.caught') ? 'caught' : 'questions'
}

const emit = (name: string, detail?: unknown) => dispatchEvent(new CustomEvent(name, { detail }))

function Typed({ line, onTick }: { line: Line; onTick: () => void }) {
  const instant = line.typed || line.kind !== 'out' && line.kind !== 'robot' || typesInstantly(line.text) || matchMedia('(prefers-reduced-motion: reduce)').matches
  const [n, setN] = useState(instant ? line.text.length : 0)
  useEffect(() => {
    if (instant || line.typed) { line.typed = true; setN(line.text.length); return }
    const dur = line.quick ? Math.min(QUICK_MS, typeDuration(line.text)) : typeDuration(line.text), t0 = performance.now()
    const id = window.setInterval(() => {
      const k = Math.min(line.text.length, Math.ceil(((performance.now() - t0) / dur) * line.text.length))
      setN(k); onTick()
      if (k >= line.text.length) { line.typed = true; clearInterval(id) }
    }, 25)
    return () => clearInterval(id)
  }, [instant, line, onTick])
  // terminal colours (highlight.ts). What the robot says keeps its own
  const pieces: Piece[] = line.kind === 'in' ? paintTyped(line.text, PROMPT, line.verdict) : line.kind === 'robot' ? [{ t: line.text }] : paintOutput(line.text, line.kind, line.paint)
  return <><Painted pieces={line.typed ? pieces : cut(pieces, n)} /></>
}

const Painted = ({ pieces }: { pieces: Piece[] }) => <>{pieces.map((p, i) => (p.c ? <span key={i} className={`sh-${p.c}`}>{p.t}</span> : p.t))}</>

export default function Sudo({ lang, gate }: { lang: Lang; gate: boolean }) {
  const [open, setOpen] = useState(false)
  const [leaving, setLeaving] = useState(false) // on its way out: still on screen, no longer in charge
  const leaveTimer = useRef(0)
  const [reveal, setReveal] = useState(false)
  const [due, setDue] = useState(revealDue) // earned, and not yet told
  const [bubble, setBubble] = useState('') // the pet robot's line on the warning screens, where Chaos (and its robot) is not up yet
  const [announced, setAnnounced] = useState<{ id: number; text: string }[]>([])
  const [text, setText] = useState('')
  const [pos, setPos] = useState({ x: 0, y: 0 })
  const [shake, setShake] = useState(false)
  const [, redraw] = useReducer((n: number) => n + 1, 0)
  const [docked, setDocked] = useState(false) // opened over a takeover: small, in a corner, no dim
  const moved = useRef(false)
  const typedRef = useRef('')
  const spot = useDock(open && docked, moved)
  const input = useRef<HTMLInputElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const win = useRef<HTMLDivElement>(null)
  const fromPage = useRef(false) // opened by typing "sudo" on the page: the next line may carry on from it
  const closing = useRef<(() => void) | null>(null) // what runs once the window has left
  const closeTimer = useRef(0)
  const back = useRef<HTMLElement | null>(null)
  const timers = useRef<number[]>([])
  const bubbleTimer = useRef(0)
  const live = useRef({ lang, gate, open })
  useLayoutEffect(() => { live.current = { lang, gate, open }; typedRef.current = text })
  const later = (ms: number, f: () => void) => { timers.current.push(window.setTimeout(f, ms)) }
  useEffect(() => () => { timers.current.forEach(clearTimeout); clearTimeout(closeTimer.current); clearTimeout(leaveTimer.current); clearTimeout(bubbleTimer.current) }, [])

  const t = (l: L) => l[live.current.lang]
  const pick = (key: string, pool: L[]) => t(draw(key, pool))

  // --- output -------------------------------------------------------------------------------------------------------------------------------
  const announce = useCallback((s: string) => { if (s.trim()) setAnnounced((a) => [...a.slice(-11), { id: visit.nextId++, text: s }]) }, [])
  const print = useCallback((s: string, kind: Kind = 'out', quick = false, paint?: Paint) => {
    visit.lines = keepLast([...visit.lines, { id: visit.nextId++, kind, text: s, typed: false, quick, paint }])
    if (kind !== 'snack') announce(s)
    redraw()
  }, [announce])
  /** Prints a line as typed at the prompt. It is uncoloured until the console has answered it (see verdict). */
  const printTyped = (line: string) => { print(`${PROMPT} ${line}`, 'in'); visit.asked = visit.lines.at(-1) ?? null }
  /** The command was answered: green for one the console knows, red for one it does not. Never for a line it turned away. */
  const verdict = (v: Verdict) => { if (visit.asked) { visit.asked.verdict = v; visit.asked = null; redraw() } }
  const toBottom = useCallback(() => { const s = scroller.current; if (s) s.scrollTop = s.scrollHeight }, [])

  /** The pet robot says something outside the window: its bubble in Chaos, a small one of ours on the warning screens. */
  const robotSays = useCallback((s: string, opts: { ms?: number; later?: boolean } = {}) => {
    if (!live.current.gate) { emit('portfolio:say', { text: s, ms: opts.ms ?? 6000, later: opts.later }); announce(s); return }
    setBubble(s); announce(s)
    clearTimeout(bubbleTimer.current)
    bubbleTimer.current = window.setTimeout(() => setBubble(''), opts.ms ?? 4500)
  }, [announce])

  const award = useCallback((id: string) => {
    if (live.current.gate) recordAchievement(id)
    else giveAward(id)
  }, [])
  const used = useCallback((id?: string) => { for (const a of noteSudoUse(id)) award(a) }, [award])

  // --- opening and closing ------------------------------------------------------------------------------------------------------------------
  /** The window has gone: hand the keyboard back and let whatever was waiting happen. */
  const gone = useCallback(() => {
    clearTimeout(leaveTimer.current)
    leaveTimer.current = 0
    setOpen(false); setLeaving(false); setText('')
    const run = closing.current
    closing.current = null
    const el = back.current
    window.setTimeout(() => { if (el?.isConnected) el.focus({ preventScroll: true }); run?.() }, BREATH_MS)
  }, [])
  const close = useCallback(() => {
    clearTimeout(closeTimer.current)
    if (leaveTimer.current) return
    for (const l of visit.lines) l.typed = true
    input.current?.blur() // so the next keys belong to the page again
    setLeaving(true)
    leaveTimer.current = window.setTimeout(gone, LEAVE_MS)
  }, [gone])

  const show = useCallback((viaTyping: boolean) => {
    if (document.querySelector('.wish, .sudo-reveal')) return
    if (leaveTimer.current) gone() // asked for again while it was leaving: finish that first
    fromPage.current = viaTyping && !visit.draft
    back.current = document.activeElement as HTMLElement | null
    moved.current = false
    setDocked(runningGags().some((g) => GAGS[g].takeover))
    setPos({ x: 0, y: 0 }); setText(visit.draft); setBubble('')
    visit.draft = ''
    visit.history.rewind()
    setOpen(true)
    void startMeter()
    if (!visit.welcomed) {
      visit.welcomed = true
      // with nothing left, the limit notice takes the welcome's place
      if (limitNow()) { takeWarning(); print(t(U.warn.limit[0]), 'robot') } else print(t(draw('welcome', P.welcome)))
    }
    warnIfDueRef.current()
  }, [print, gone])

  /** The usage warning that is now due, if any: each once until the balance has recovered. */
  const warnIfDue = (): boolean => {
    const level = takeWarning()
    if (!level) return false
    print(pick(`warn-${level}`, level === 1 ? U.warn.gentle : level === 2 ? U.warn.firm : U.warn.limit), 'robot')
    return true
  }
  const warnIfDueRef = useRef(warnIfDue)
  useLayoutEffect(() => { warnIfDueRef.current = warnIfDue })

  // typed on the page: "sudo" opens the console; during the crawl a bare "estop" gets a nudge; a hidden word typed the plain way
  // does nothing but have the robot say that it needs sudo
  useEffect(() => {
    let buf = ''
    const k = (e: KeyboardEvent) => {
      if (!e.isTrusted || e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1) return
      if ((e.target as HTMLElement | null)?.closest?.('input, textarea, select, [contenteditable]')) return
      if (live.current.open && !leaveTimer.current) return
      if (document.documentElement.classList.contains('wish-open')) { buf = ''; return } // the voucher has the screen
      buf = (buf + e.key.toLowerCase()).slice(-12)
      if (!isKeyboardDevice()) return
      if (buf.endsWith('sudo')) { buf = ''; e.preventDefault(); show(true); return }
      if (live.current.gate) {
        if (buf.endsWith('estop') && (where() === 'crawl' || where() === 'questions')) { buf = ''; robotSays(t(P.estop.nudge)) }
        return
      }
      const plain = commandSecrets().find((s) => !s.requiresUnlock && s.trigger.kind === 'word' && buf.endsWith(s.command!))
      if (plain) {
        buf = ''
        if (performance.now() - visit.nudged > NUDGE_GAP) { visit.nudged = performance.now(); robotSays(t(P.teach), { ms: 7000, later: true }) }
      }
    }
    // before every other listener, so a plain word is seen even when Remix swallows it
    addEventListener('keydown', k, true)
    return () => removeEventListener('keydown', k, true)
  }, [show, robotSays])

  // while the console is up: the page's own word listeners hear nothing, and Escape closes only the console
  useEffect(() => {
    if (!open || leaving) return
    const root = document.documentElement
    root.classList.add('sudo-open')
    root.classList.toggle('sudo-docked', docked)
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); close(); return }
      if (e.key.length === 1 && !(e.target as HTMLElement | null)?.matches?.(TYPED_BY_HAND)) e.stopImmediatePropagation()
    }
    addEventListener('keydown', k, true)
    return () => { root.classList.remove('sudo-open', 'sudo-docked'); removeEventListener('keydown', k, true) }
  }, [open, leaving, close, docked])

  useLayoutEffect(() => { if (open) { input.current?.focus({ preventScroll: true }); toBottom() } }, [open, toBottom])

  // while the console is open over a takeover, the timers that count towards getting out of it stand still (escapeClock.ts)
  useEffect(() => {
    if (!open || leaving) return
    const sync = () => holdEscapes(runningGags().some((g) => GAGS[g].takeover))
    sync()
    const off = onGagsChange(sync)
    return () => { off(); holdEscapes(false) }
  }, [open, leaving])

  /** An effect could not be paid for to the end: it has been stopped (gags.ts), and the console and the robot say so. */
  const ranOut = (name: GagName) => {
    if (name === 'wipe') print(t(U.wipeCancelled))
    print(t(U.warn.limit[0]), 'robot')
    if (limitNow()) takeWarning() // said just now: not again
    const line = visit.ranOut++ ? pick('abort', U.abort) : t(U.abort[0])
    later(250, () => robotSays(line, { ms: 6000 }))
    later(60, () => { toBottom(); if (live.current.open && !leaveTimer.current && document.activeElement === document.body) input.current?.focus({ preventScroll: true }) })
  }
  const started = (name: GagName, byConsole: boolean) => {
    if (byConsole) {
      const p = visit.pending
      if (p?.gag !== name) return
      visit.pending = null
      chargeRest(name, p.step, spend, () => ranOutRef.current(name))
      return
    }
    if (!GAGS[name].takeover || !live.current.open || leaveTimer.current || closing.current) return
    visit.draft = typedRef.current
    print(t(U.interrupted), 'robot')
    close()
  }
  const ranOutRef = useRef(ranOut)
  const startedRef = useRef(started)
  useLayoutEffect(() => { ranOutRef.current = ranOut; startedRef.current = started })
  useEffect(() => onGagStart((name, byConsole) => startedRef.current(name, byConsole)), [])
  // the warning screens came or went under the console: it leaves with them
  const wasGate = useRef(gate)
  useEffect(() => { if (wasGate.current !== gate) { wasGate.current = gate; closing.current = null; clearTimeout(leaveTimer.current); leaveTimer.current = 0; setOpen(false); setLeaving(false); setBubble('') } }, [gate])

  // the end of the crawl: the first time, estop is earned and the news gets its moment
  useEffect(() => onCrawlSurvived(() => {
    // Proceed stays clickable above the dim, so the console may still be open: it does not follow the visitor onto the questions
    if (live.current.open) close()
    if (!isKeyboardDevice()) return
    const first = unlockEstop()
    recordAchievement('survived-crawl')
    if (first) setDue(true) // told once they are inside, not over the questions
  }), [close])

  // the news waits until the visitor is in: no warning screens, no entry banner, nothing else on the screen, and somebody looking
  useEffect(() => {
    if (!due || gate || reveal) return
    let since = 0
    const id = window.setInterval(() => {
      if (document.hidden || document.querySelector(REVEAL_WAITS)) { since = 0; return }
      since ||= performance.now()
      if (performance.now() - since < REVEAL_SETTLE) return
      clearInterval(id)
      setReveal(true)
    }, 100)
    return () => clearInterval(id)
  }, [due, gate, reveal])
  const revealDone = useCallback(() => { revealSeen(); setDue(false); setReveal(false) }, [])

  // --- commands -----------------------------------------------------------------------------------------------------------------------------
  const found = () => foundIds()
  const unlocked = (e: SecretEntry) => (e.requiresUnlock ? estopUnlocked() : true)
  const isFound = (e: SecretEntry) => (e.requiresUnlock ? estopUnlocked() : found().includes(e.ach))
  const knownCommands = () => commandSecrets().filter(isFound).map((s) => s.command!)

  const nope = () => { sfx('error'); setShake(true); later(160, () => setShake(false)) }

  const leaveThen = (run: (() => void) | null, ms = RUN_DELAY) => {
    closing.current = run
    clearTimeout(closeTimer.current)
    closeTimer.current = window.setTimeout(close, ms)
  }

  /** Why a hidden word cannot run right now, if it cannot. */
  const blocked = (e: SecretEntry): L | null => {
    if (live.current.gate) return P.msg.needChaos
    if (document.querySelector(OVERLAYS)) return P.msg.busy
    if ((e.id === 'cat' || e.id === 'idris') && document.querySelector('.page')) return P.msg.needHome
    if (e.id === 'moon' && document.querySelector('.moon.locked')) return P.msg.moonLocked
    if (e.id === 'moon' && !document.querySelector('.moon')) return P.msg.busy
    if (e.id === 'cookie' && document.querySelector('.scout-dock.stuffed')) return P.msg.stuffed
    if (e.id === 'cookie' && document.querySelector('.cookie-pile')) return P.msg.busy
    return null
  }

  // --- the usage limit (chaos/tokens, docs/TOKENS.md) ------------------------------------------------------------------------------------
  /** Nothing left: the line gets a notice instead of being run, each one a little further gone than the last. */
  const turnAway = () => {
    const n = ++visit.turnedAway
    if (n <= U.refusals.length) print(t(U.refusals[n - 1]), 'robot')
    else if (n === U.refusals.length + 1) { print(t(U.sigh), 'robot'); nope(); robotSays(t(U.sighRobot), { ms: 1800 }) }
    else print(pick('limit-more', U.more), 'robot')
    if (n < TOKENS.REFUSALS_THEN_CLOSE) return
    visit.turnedAway = 0
    const bye = t(U.closed)
    leaveThen(() => robotSays(bye), 700)
  }
  /** Pays for a command about to run. The size of one installment, or null when it cannot be afforded and has been refused. */
  const pay = (cost: Cost, answer: Verdict = 'ok'): number | null => {
    if (cost.base <= 0) { verdict(answer); return 0 }
    const step = quote(cost.base) / cost.stages // the price of every installment is settled now
    if (!spendFor(step, cost.base / cost.stages)) { print(pick('notEnough', U.notEnough), 'robot'); nope(); return null }
    markPaid()
    verdict(answer)
    return step
  }
  const gagOf = (a: Action): GagName | undefined => (a.k === 'wipe' ? 'wipe' : a.k === 'secret' && !a.entry.requiresUnlock ? gagForWord(a.entry.command!) : undefined)

  /** `kill rick` and its kind: stops running effects through their abort. Nothing else on the page is ever touched. */
  const kill = (a: Extract<Action, { k: 'kill' }>, cost: Cost) => {
    if (!a.word) {
      if (pay(cost) === null) return
      print(t(U.kill.usage).replaceAll('{c}', a.cmd)); nope()
      return
    }
    const running = runningGags().filter((g) => GAGS[g].killable)
    const hits = a.targets === 'popups' ? running : running.filter((g) => a.targets?.includes(g))
    if (pay(cost) === null) return
    if (!running.length) { print(t(U.kill.nothing)); return }
    if (!hits.length) { print(t(U.kill.noProcess).replace('{c}', a.cmd).replace('{w}', a.word)); nope(); return }
    for (const g of hits) {
      if (!abortGag(g, 'kill')) continue
      visit.kills++
      const lines = (U.kill.done as Record<string, L[]>)[g]
      if (lines) print(pick(`kill-${g}`, lines), 'out', true)
    }
    if (running.length >= 2 || visit.kills >= 3) award('killer')
    used()
    leaveThen(null)
  }

  const runEstop = (cost: Cost) => {
    const w = where()
    if (w === 'crawl' || w === 'questions') {
      if (pay(cost) === null) return
      const line = t(P.estop.engaged)
      print(line, 'robot')
      used()
      // the line is read, the window leaves, and the visitor is in
      leaveThen(() => { engageEstop(); sayOnArrival(line) })
      return
    }
    print(t(w === 'notice' ? P.estop.notStarted : w === 'caught' ? P.estop.over : P.estop.inChaos), 'robot')
  }
  /** The pet robot is only there once the site is: its line waits for it. */
  const sayOnArrival = (line: string) => {
    let tries = 0
    const id = window.setInterval(() => {
      const there = !live.current.gate && !!document.querySelector('.scout-dock')
      if (!there && ++tries < 80) return
      clearInterval(id)
      if (there) robotSays(line, { ms: 5000, later: true })
    }, 150)
    timers.current.push(id)
  }

  const act = (line: string) => {
    const secrets = commandSecrets()
    const a = resolve(line, { secrets, unlocked })
    if (a.k === 'empty') return
    if (a.k === 'repeat') {
      const last = visit.history.last()
      // it costs what it repeats, so with nothing left it is turned away like that would be
      const again = last ? resolve(last, { secrets, unlocked }) : null
      if (again && costOf(again, gagOf(again)).base > 0 && limitNow()) { turnAway(); return }
      if (!last) { print(t(P.msg.nothingToRepeat), 'robot'); return }
      verdict('ok')
      print(pick('repeat', P.repeat), 'robot')
      printTyped(last)
      act(last)
      return
    }
    const gag = gagOf(a)
    const cost = costOf(a, gag)
    if (limitNow()) { if (cost.base > 0) { turnAway(); return } } else visit.turnedAway = 0
    if (a.k === 'builtin') {
      if (pay(cost) === null) return
      if (a.name === 'help') P.help.forEach((l) => print(t(l), 'man', false, 'help'))
      else if (a.name === 'whoami') {
        const reach = foundFor(found(), true)
        print(t(P.msg.whoami).replace('{n}', String(secrets.filter(isFound).length)).replace('{m}', String(secrets.length)), 'man')
        print(t(P.msg.whoamiAch).replace('{a}', String(reach.length)).replace('{b}', String(totalFor(true))), 'man')
      } else if (a.name === 'ls') {
        // the words already found, among a few files of no importance
        print([...U.files.map((f) => f.name), ...knownCommands()].join('   '), 'man', false, 'ls')
      } else if (a.name === 'history') {
        const all = visit.history.all().slice(0, -1)
        print(all.length ? all.map((c, i) => `${String(i + 1).padStart(3)}  ${c}`).join('\n') : t(P.msg.historyEmpty), 'man', false, all.length ? 'history' : undefined)
      } else if (a.name === 'clear') { visit.lines = []; redraw() }
      else if (a.name === 'exit') { const bye = pick('exit', P.exit); announce(bye); leaveThen(() => robotSays(bye), 120) }
      else if (a.name === 'man') {
        const page = manPage({
          lang: live.current.lang, secrets, found: isFound, unlocked: isFound, bug: pick('bugs', P.bugs),
          text: {
            title: P.man.title, nameLine: P.man.nameLine, youNo: P.man.youNo, youYes: P.man.youYes, estopLocked: P.man.estopLocked,
            describe: (e) => (P.man[e.command!] ? t(P.man[e.command!]) : t(e.name)),
          },
        })
        const first = visit.nextId
        // the command table hangs its wrapped lines under the description; everything else wraps under its own indent
        page.forEach((l, i) => print(l || ' ', i === 0 || /^[A-Z][A-Z ]+$/.test(l) ? 'head' : /^ {2}(\S+ {2,}|_{6})/.test(l) ? 'row' : /^ {2}/.test(l) ? 'indent' : 'man'))
        // a manual is read from the top
        window.setTimeout(() => { const el = scroller.current?.querySelector<HTMLElement>(`[data-line="${first}"]`); if (el && scroller.current) scroller.current.scrollTop = el.offsetTop - 2 }, 30)
      }
      return
    }
    if (a.k === 'file') {
      if (pay(cost) === null) return
      const file = U.files.find((f) => f.name === a.name.replace(/^\.\//, ''))
      if (file) print(t(file.text), 'man')
      else print(t(U.noFile).replace('{w}', a.name.slice(0, 40)))
      return
    }
    if (a.k === 'kill') { kill(a, cost); return }
    if (a.k === 'locked') {
      if (pay(cost) === null) return
      if (!a.hadSudo) { print(t(P.estop.nudge), 'robot'); nope(); return }
      // the first refusal of a visit is the classic pair; after that they come from the pools
      const first = visit.refused++ === 0
      const no = first ? t(P.refusals[0]) : pick('refusals', P.refusals)
      const aside = first ? t(P.asides[0]) : pick('asides', P.asides)
      print(no); nope()
      later(1000, () => print(aside, 'robot'))
      return
    }
    if (a.k === 'secret') {
      const e = a.entry
      if (e.requiresUnlock) { runEstop(cost); return }
      const why = blocked(e)
      if (why) { verdict('ok'); print(t(why), 'robot'); nope(); return }
      const step = pay(cost)
      if (step === null) return
      print(P.results[e.id] ? t(P.results[e.id]) : t(P.results.fallback).replace('{w}', e.command!), 'out', true)
      leaveThen(() => {
        used(e.id)
        visit.pending = gag ? { gag, step } : null
        if (gag) expectGag(gag)
        emit('portfolio:sudo-run', { id: e.id, command: e.command })
      })
      return
    }
    if (a.k === 'sandwich') {
      if (pay(cost) === null) return
      print(t(P.sandwich.grant), 'robot')
      print('', 'snack')
      used()
      return
    }
    if (a.k === 'wipe') {
      if (live.current.gate) { print(t(P.msg.needChaos), 'robot'); nope(); return }
      if (document.querySelector(OVERLAYS)) { print(t(P.msg.busy), 'robot'); nope(); return }
      const step = pay(cost)
      if (step === null) return
      leaveThen(() => { used(); visit.pending = { gag: 'wipe', step }; expectGag('wipe'); emit('portfolio:wipe') }, 0)
      return
    }
    if (a.k === 'egg') {
      if (pay(cost) === null) return
      print(t(FAKE[a.egg] ?? P.eggs[a.egg]).replace('{email}', links.email), 'robot')
      return
    }
    if (pay(cost, 'bad') === null) return
    const word = a.word.length > 40 ? `${a.word.slice(0, 40)}...` : a.word
    print(`bash: ${word}: command not found`, 'out', false, 'notfound')
    if (a.warm) {
      // the line about beans belongs to one word only, so it can never point at another
      const pool = distance(a.word, 'coffee') <= 2 ? WARM.slice(0, 1) : [...WARM.slice(1), ...P.warm]
      print(pick(pool.length === 1 ? 'warm-beans' : 'warm', pool).replace('{w}', word), 'robot')
    } else print(pick('errors', P.errors), 'robot')
    nope()
  }

  const submit = () => {
    if (closing.current) return // the window is already on its way out
    for (const l of visit.lines) l.typed = true
    const typed = text
    setText('')
    const joined = fromPage.current ? joinPageSudo(typed) : typed
    fromPage.current = false
    const shown = joined.trim()
    printTyped(shown)
    if (!shown) return
    visit.history.push(shown)
    run(shown)
  }
  const run = (line: string) => {
    act(line)
    // a warning printed as the window is about to leave keeps it a moment longer
    if (warnIfDue() && closing.current) leaveThen(closing.current, READ_MS)
    later(0, toBottom)
  }

  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') { e.preventDefault(); if (!e.nativeEvent.isComposing) submit() }
    else if (e.key === 'ArrowUp') { e.preventDefault(); const v = visit.history.prev(); if (v !== null) setText(v) }
    else if (e.key === 'ArrowDown') { e.preventDefault(); const v = visit.history.next(); if (v !== null) setText(v) }
    else if (e.key === 'Tab' && !e.shiftKey && text.trim()) {
      const r = complete(text, knownCommands())
      if (!r.options.length) return // nothing to complete: Tab moves on as usual
      e.preventDefault()
      setText(r.value)
      if (r.options.length > 1) { print(t(P.msg.completions).replace('{list}', r.options.join('  ')), 'man'); later(0, toBottom) }
    }
  }

  const change = (v: string) => {
    setText(v)
    // "sudo estop" typed straight onto the page while the crawl runs needs no Enter
    if (fromPage.current && /^[ _-]estop$/i.test(v) && (where() === 'crawl' || where() === 'questions') && estopUnlocked()) {
      fromPage.current = false
      setText('')
      printTyped('sudo estop')
      visit.history.push('sudo estop')
      run('sudo estop')
    }
  }

  // --- dragging by the title bar ------------------------------------------------------------------------------------------------------------
  const drag = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button') || e.button !== 0) return
    const el = win.current
    if (!el) return
    e.preventDefault()
    const bar = e.currentTarget, r = el.getBoundingClientRect()
    const x0 = e.clientX, y0 = e.clientY, p0 = pos
    const header = live.current.gate ? 0 : Math.max(0, document.querySelector('.site-header')?.getBoundingClientRect().bottom ?? 0)
    bar.setPointerCapture(e.pointerId)
    const move = (m: PointerEvent) => {
      moved.current = true
      const dx = Math.min(innerWidth - r.right, Math.max(-r.left, m.clientX - x0))
      const dy = Math.min(innerHeight - 48 - r.top, Math.max(header - r.top, m.clientY - y0))
      setPos({ x: p0.x + dx, y: p0.y + dy })
    }
    const up = () => { bar.removeEventListener('pointermove', move); bar.removeEventListener('pointerup', up); bar.removeEventListener('pointercancel', up) }
    bar.addEventListener('pointermove', move)
    bar.addEventListener('pointerup', up)
    bar.addEventListener('pointercancel', up)
  }

  const ateRef = useRef<() => void>(() => {})
  ateRef.current = () => { award('snack'); print(pick('ate', P.sandwich.ate), 'robot'); later(0, toBottom) }
  const ate = useCallback(() => ateRef.current(), [])

  // on the warning screens the console lives inside them, so their Proceed button can stay above its dim
  const host = gate ? document.querySelector<HTMLElement>('.gate') ?? document.body : document.body

  return (
    <>
      {createPortal(<div className="sr-only sudo-live" role="log" aria-live="polite">{announced.map((a) => <p key={a.id}>{a.text}</p>)}</div>, document.body)}
      {open && createPortal(
        <div className={['sudo-layer', docked && 'docked', spot?.tight && 'tight', spot?.glide && 'glide', leaving && 'leaving'].filter(Boolean).join(' ')} onClick={(e) => e.stopPropagation()}>
          {!docked && <div className="sudo-dim" aria-hidden="true" />}
          <div ref={win} className="sudo-win" role="dialog" aria-label={P.ui.dialog[lang]} data-dock={spot?.corner}
            style={{ ['--dx' as string]: `${pos.x}px`, ['--dy' as string]: `${pos.y}px`, ...(docked && spot ? { left: spot.left, top: spot.top, width: spot.width, maxHeight: spot.height } : {}) }}>
            <div className={shake ? 'sudo-frame shake' : 'sudo-frame'}>
              <div className="sudo-bar" onPointerDown={drag}>
                <button className="sudo-x" onClick={close} aria-label={P.ui.close[lang]}><span><X size={11} strokeWidth={4} aria-hidden="true" /></span></button>
                <i aria-hidden="true" /><i aria-hidden="true" />
                <b>{P.ui.title[lang]}</b>
              </div>
              {TOKEN_METER_VISIBLE && <Meter lang={lang} />}
              <div className="sudo-scroll" ref={scroller} onPointerUp={() => { if (!getSelection()?.toString()) input.current?.focus({ preventScroll: true }) }}>
                {visit.lines.map((l) => l.kind === 'snack'
                  ? <Sandwich key={l.id} label={P.sandwich.label[lang]} animate={!visit.echoed.has(l.id)} onEaten={() => { visit.echoed.add(l.id); ate() }} />
                  : <p key={l.id} data-line={l.id} className={`sl sl-${l.kind}`} aria-hidden="true"><Typed line={l.kind === 'indent' ? { ...l, text: l.text.trimStart(), typed: true } : l} onTick={toBottom} /></p>)}
                <form className="sudo-prompt" onSubmit={(e) => { e.preventDefault(); submit() }} autoComplete="off">
                  <label htmlFor="sudo-input" aria-hidden="true"><Painted pieces={paintPrompt(PROMPT)} /></label>
                  <input id="sudo-input" ref={input} type="text" value={text} maxLength={80} onChange={(e) => change(e.target.value)} onKeyDown={onKey}
                    aria-label={P.ui.input[lang]} autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} enterKeyHint="go" />
                </form>
              </div>
            </div>
          </div>
        </div>,
        host,
      )}
      {gate && bubble && !open && createPortal(
        <div className="sudo-say" aria-hidden="true" onClick={() => setBubble('')}><p>{bubble}</p><Scout size={56} pose="look" /></div>,
        host,
      )}
      {reveal && !gate && <Reveal lang={lang} onDone={revealDone} />}
    </>
  )
}
