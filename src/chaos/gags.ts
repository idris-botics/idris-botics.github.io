// Which gags are on screen right now, and how to stop each one. The sudo console uses it to dock beside them, to step aside when one
// starts by itself, to charge them in installments, and for its kill commands.
//
// THE ABORT CONTRACT (docs/TOKENS.md): a gag's abort() leaves the page exactly as it was before the gag: video and audio stopped and
// unloaded, overlays and physics bodies gone, timers cancelled, scroll lock released, focus given back, the pet robot back to normal.
// An achievement already earned by starting it stays. Aborting is not "watching to the end".
import { useEffect, useRef } from 'react'
import { SECRETS, commandSecrets } from './secretsRegistry'
import { hushSounds } from './sfx'

export type GagName = 'rick' | 'cena' | 'omae' | 'cat' | 'julien' | 'flood' | 'summon' | 'moon' | 'wipe' | 'cookie' | 'remix'
export type Corner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'
export type AbortWhy = 'kill' | 'tokens'

type GagInfo = {
  /** Covers the screen: a console that is open steps aside when one starts by itself. */
  takeover: boolean
  /** The kill commands (and running out of usage) can stop it. */
  killable: boolean
  /** What must stay visible beside a docked console: the picture itself, its close button and the countdown. */
  focus: string
}

export const GAGS: Record<GagName, GagInfo> = {
  rick: { takeover: true, killable: true, focus: '.rick-video, .rick-x, .rick .vid-count' },
  cena: { takeover: true, killable: true, focus: '.cena-video, .cena-b, .cena-x, .cena .vid-count' },
  omae: { takeover: true, killable: true, focus: '.clip-video, .clip-x, .clip .vid-count, .omae-line, .omae-nani' },
  cat: { takeover: true, killable: true, focus: '.clip-video, .clip-x, .clip .vid-count' },
  julien: { takeover: true, killable: true, focus: '.clip-video, .clip-x, .clip .vid-count' },
  flood: { takeover: true, killable: true, focus: '.coffee-flood, .coffee-brew' },
  summon: { takeover: true, killable: true, focus: '.royal' },
  moon: { takeover: true, killable: true, focus: '.pile-note, .wait-note' },
  wipe: { takeover: true, killable: true, focus: '.wipe' },
  cookie: { takeover: false, killable: true, focus: '.cookie, .cookie-pile' },
  // the Remix flush does the count reset as it plays, so it is never cut off
  remix: { takeover: true, killable: false, focus: '.remix-statement, .remix-banner' },
}

/** The corner a console opened over this effect would rather have: said by the registry entry that shows it. */
export const dockFor = (name: GagName): Corner => SECRETS.find((s) => s.gag === name && s.consoleDock)?.consoleDock ?? 'top-left'

// Remix deals the hidden words each other's effects. Chaos says how; the console asks, to know what a command will cost.
let dealer: (word: string) => string = (w) => w
export function setDealer(f: (word: string) => string): () => void {
  dealer = f
  return () => { if (dealer === f) dealer = (w) => w }
}
export const gagForWord = (word: string): GagName | undefined => { const dealt = dealer(word); return commandSecrets().find((s) => s.command === dealt)?.gag }

type Running = { abort: (why: AbortWhy) => void }
const running = new Map<GagName, Running>()
const changed = new Set<() => void>()
const started = new Set<(name: GagName, byConsole: boolean) => void>()
const expected = new Map<GagName, number>()
/** A gag the console asks for may take a few seconds to appear (two barrel rolls come before the Rick roll). */
const EXPECT_MS = 9000

/** The console is about to start this one itself. */
export const expectGag = (name: GagName, now: number = performance.now()) => { expected.set(name, now + EXPECT_MS) }

export function addGag(name: GagName, abort: (why: AbortWhy) => void, now: number = performance.now()): () => void {
  const entry: Running = { abort }
  const fresh = !running.has(name)
  running.set(name, entry)
  const byConsole = (expected.get(name) ?? 0) >= now
  expected.delete(name)
  if (fresh) started.forEach((f) => f(name, byConsole))
  changed.forEach((f) => f())
  return () => { if (running.get(name) === entry) { running.delete(name); changed.forEach((f) => f()) } }
}

export const runningGags = (): GagName[] => [...running.keys()]
export const isRunning = (name: GagName): boolean => running.has(name)
export const onGagsChange = (f: () => void): (() => void) => { changed.add(f); return () => { changed.delete(f) } }
export const onGagStart = (f: (name: GagName, byConsole: boolean) => void): (() => void) => { started.add(f); return () => { started.delete(f) } }

/** Stops one running gag through its abort contract. False when it is not running or cannot be stopped. */
export function abortGag(name: GagName, why: AbortWhy): boolean {
  const g = running.get(name)
  if (!g || !GAGS[name].killable) return false
  running.delete(name)
  hushSounds() // synthesised sound already scheduled would play on without this
  g.abort(why)
  changed.forEach((f) => f())
  return true
}

/** In a component: this gag is on screen while `active`, and `abort` stops it. */
export function useGag(name: GagName, active: boolean, abort: (why: AbortWhy) => void) {
  const latest = useRef(abort)
  useEffect(() => { latest.current = abort })
  useEffect(() => (active ? addGag(name, (why) => latest.current(why)) : undefined), [name, active])
}
