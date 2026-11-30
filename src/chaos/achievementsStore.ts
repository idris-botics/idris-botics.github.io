// Chaos progress: which achievements a visitor has found. It lasts. It is kept in three places on this device, written together and read back
// newest-first, and nothing here is ever sent anywhere (no network, no logging):
//   1. localStorage   - the full record
//   2. IndexedDB      - the full record (survives someone clearing localStorage)
//   3. a first-party cookie - only the list of found ids, one year, SameSite=Lax, Secure
// Every storage call is wrapped, so private mode or blocked storage only means the progress lasts less long; it never breaks the page.
//
// The record is a map of achievement id -> { found: true, at: when, help: hint tier used (0 none, 3 = the answer) }.
// When secrets are added or removed nothing is thrown away: on load every id the registry still knows is kept and only unknown ids are dropped,
// so x / N stays correct. SCHEMA changes only when the *format* changes; each old format has a migration below.
// The one deliberate exception is a raised EPOCH (epoch.ts): copies saved before it are ignored, each judged on its own.
import { ACH_NAMES } from './secretsRegistry'
import { readPace, type Pace } from './tokens/ledger'
import { EPOCH, EPOCH_KEY } from './epoch'

export const SCHEMA = 1
export const PROGRESS_KEY = 'chaos-progress' // localStorage
export const COOKIE_NAME = `chaos_progress_${EPOCH}`
const OLD_COOKIE_NAMES = ['chaos_progress', ...Array.from({ length: EPOCH - 2 }, (_, i) => `chaos_progress_${i + 2}`)]
const COOKIE_MAX_AGE = 31536000 // one year, in seconds
const IDB_NAME = 'idris-site'
const IDB_STORE = 'kv'
const IDB_KEY = 'progress'
const IDB_TIMEOUT = 1500
// shapes only older builds wrote. All of them are from before the current epoch, so they are removed unread
const LEGACY_LOCAL = 'achievements' // schema 0: a bare list of ids
const LEGACY_SESSION = 'achievements-state' // schema 0: { v, list, keep }
const EARLIER_STATE = ['chaos-sudo', 'chaos-remix', 'chaos-remix-runs'] // console and Remix state: cleared once per epoch

/** `via: 'code'` is one brought in by a save code and not yet done in this browser. It counts like any other, except towards the wish voucher. */
export type Entry = { found: true; at: number; help: number; via?: 'code' }
export type Found = Record<string, Entry>
/** `pace` is the sudo console's usage ledger (tokens/ledger.ts), under a neutral name. It travels with the record and survives a Remix reset. */
export type Saved = { schema: number; updated: number; found: Found; pace?: Pace }

const known = (id: string): boolean => Object.prototype.hasOwnProperty.call(ACH_NAMES, id) // not `in`: ids like "constructor" are not secrets
const isStr = (x: unknown): x is string => typeof x === 'string'
const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)
const num = (x: unknown, d: number) => (typeof x === 'number' && Number.isFinite(x) ? x : d)

// --- formats and migrations -------------------------------------------------------------------------------------------------------------------

/** One function per old format version: takes that version's data, returns the next version's. */
export const MIGRATIONS: Record<number, (raw: unknown) => unknown> = {
  // 0 -> 1: a plain list of ids (old localStorage list, or the old { v, list, keep } session state) becomes a found map. The list order is the order they were found.
  0: (raw) => {
    const list = (Array.isArray(raw) ? raw : isObj(raw) && Array.isArray(raw.list) ? raw.list : []).filter(isStr)
    const t = Date.now()
    return { schema: 1, updated: t, found: Object.fromEntries(list.map((id, i) => [id, { found: true, at: t - list.length + i, help: 0 }])) }
  },
}

/** Which format is this? null when it is not progress at all. */
const schemaOf = (raw: unknown): number | null => {
  if (isObj(raw) && typeof raw.schema === 'number' && raw.schema >= 1) return raw.schema
  if (Array.isArray(raw) || (isObj(raw) && Array.isArray(raw.list))) return 0
  return null
}

/** Keeps every id the registry still has and drops the rest; repairs odd values. */
function sanitize(raw: unknown): Saved | null {
  if (!isObj(raw) || !isObj(raw.found)) return null
  const found: Found = {}
  for (const [id, e] of Object.entries(raw.found)) {
    if (!known(id)) continue // an id that no longer exists
    const o = isObj(e) ? e : {}
    found[id] = { found: true, at: num(o.at, 0), help: Math.min(3, Math.max(0, Math.round(num(o.help, 0)))), ...(o.via === 'code' ? { via: 'code' as const } : {}) }
  }
  const pace = readPace(raw.pace)
  return { schema: SCHEMA, updated: num(raw.updated, 0), found, ...(pace ? { pace } : {}) }
}

/** Reads progress in any format this site has ever used (or one from a newer build, as far as it can be understood). */
export function migrate(raw: unknown): Saved | null {
  let schema = schemaOf(raw)
  if (schema === null) return null
  let cur = raw
  while (schema < SCHEMA) { cur = MIGRATIONS[schema](cur); schema++ }
  return sanitize(cur)
}

// --- state ------------------------------------------------------------------------------------------------------------------------------------

/** A stored copy counts only if it was saved in this epoch. */
const readCurrent = (raw: unknown): Saved | null => (isObj(raw) && raw.epoch === EPOCH ? migrate(raw) : null)
const stamped = (s: Saved) => ({ ...s, epoch: EPOCH })

const blank = (): Saved => ({ schema: SCHEMA, updated: 0, found: {} })
let state: Saved = blank()
let fromCookie = false // the record came from the cookie alone, so it has no time and must not outvote IndexedDB
const listeners = new Set<() => void>()
const notify = () => listeners.forEach((f) => { try { f() } catch { /* a listener must not break the others */ } })

const bump = () => Math.max(Date.now(), state.updated + 1)
/** The time for the next found achievement: now, but always after the ones already found, so the order they were found in is kept. */
const nextAt = () => Math.max(Date.now(), ...Object.values(state.found).map((e) => e.at + 1))

/** Found achievement ids, in the order they were found. Always ids the registry knows. */
export const foundIds = (): string[] =>
  Object.entries(state.found).sort((a, b) => a[1].at - b[1].at || a[0].localeCompare(b[0])).map(([id]) => id)
export const foundEntry = (id: string): Entry | undefined => state.found[id]
/** Found by doing it here, not only carried in by a save code. */
export const earnedHere = (id: string): boolean => !!state.found[id] && state.found[id].via !== 'code'
export const savedPace = (): Pace | undefined => state.pace
/**
 * The ledger changed: written to the same places as the rest, once they have been read (see progressReady). The record keeps its time,
 * so saving a balance never makes this copy of the achievements outvote another. It does not tell the achievement listeners.
 */
export function storePace(pace: Pace) {
  state = { ...state, pace }
  persist()
}
/** Drops the ledger (the owner's labreset): the next reset or save writes the record without it. */
export function forgetPace() { const next = { ...state }; delete next.pace; state = next }
/** The newer of two ledgers (the one brought up to date last). */
const laterPace = (a?: Pace, b?: Pace): Pace | undefined => (!a ? b : !b ? a : b.at > a.at ? b : a)

const earned = new Set<(id: string) => void>()
/** Told when an achievement is found by doing something here (not when a save code brings it in). */
export const onAchievementEarned = (fn: (id: string) => void): (() => void) => { earned.add(fn); return () => { earned.delete(fn) } }
export const subscribeProgress = (fn: () => void): (() => void) => { listeners.add(fn); return () => { listeners.delete(fn) } }

// --- the three places -------------------------------------------------------------------------------------------------------------------------

function readLocal(): Saved | null {
  try { return readCurrent(JSON.parse(localStorage.getItem(PROGRESS_KEY) ?? 'null')) } catch { return null }
}

const cookieParts = (): string[] | null => {
  try {
    const m = document.cookie.split('; ').find((c) => c.startsWith(`${COOKIE_NAME}=`))
    return m ? decodeURIComponent(m.slice(COOKIE_NAME.length + 1)).split('.') : null
  } catch { return null }
}
function readCookie(): string[] | null {
  const parts = cookieParts()
  return parts ? parts.filter(known) : null
}

const writeLocal = (s: Saved) => { try { localStorage.setItem(PROGRESS_KEY, JSON.stringify(stamped(s))) } catch { /* storage can be blocked or full */ } }

function writeCookie(ids: string[]) {
  try {
    const base = `${COOKIE_NAME}=${encodeURIComponent(ids.join('.'))}; Path=/; SameSite=Lax; Secure`
    document.cookie = ids.length ? `${base}; Max-Age=${COOKIE_MAX_AGE}` : `${COOKIE_NAME}=; Path=/; SameSite=Lax; Secure; Max-Age=0`
  } catch { /* cookies can be blocked */ }
}

/** Opens the little database; null when IndexedDB is missing, blocked or slow (some private modes never answer). */
function openDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    let done = false
    const finish = (db: IDBDatabase | null) => { if (!done) { done = true; resolve(db) } }
    try {
      if (typeof indexedDB === 'undefined') return finish(null)
      const t = setTimeout(() => finish(null), IDB_TIMEOUT)
      const req = indexedDB.open(IDB_NAME, 1)
      req.onupgradeneeded = () => { try { req.result.createObjectStore(IDB_STORE) } catch { /* ignore */ } }
      req.onsuccess = () => { clearTimeout(t); finish(req.result) }
      req.onerror = () => { clearTimeout(t); finish(null) }
      req.onblocked = () => { clearTimeout(t); finish(null) }
    } catch { finish(null) }
  })
}

async function readIdb(): Promise<Saved | null> {
  const db = await openDb()
  if (!db) return null
  try {
    return await new Promise<Saved | null>((resolve) => {
      try {
        const r = db.transaction(IDB_STORE, 'readonly').objectStore(IDB_STORE).get(IDB_KEY)
        r.onsuccess = () => resolve(readCurrent(r.result ?? null))
        r.onerror = () => resolve(null)
      } catch { resolve(null) }
    })
  } finally { try { db.close() } catch { /* ignore */ } }
}

async function writeIdb(s: Saved): Promise<void> {
  const db = await openDb()
  if (!db) return
  try {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE, 'readwrite')
        tx.objectStore(IDB_STORE).put(stamped(s), IDB_KEY)
        tx.oncomplete = () => resolve()
        tx.onerror = () => resolve()
        tx.onabort = () => resolve()
      } catch { resolve() }
    })
  } finally { try { db.close() } catch { /* ignore */ } }
}

let idbQueue: Promise<void> = Promise.resolve()
/** Writes go one after another so an older save can never land after a newer one. */
const queueIdb = (s: Saved) => { idbQueue = idbQueue.then(() => writeIdb(s)).catch(() => {}) }
/** Resolves once every queued IndexedDB write has finished (for tests). */
export const progressWritesDone = (): Promise<void> => idbQueue

/** Writes to all three places. `idb` false skips IndexedDB (when the record just came from there). */
function persist(idb = true) {
  const snapshot = { ...state, found: { ...state.found } }
  writeLocal(snapshot)
  const restored = Object.entries(snapshot.found).filter(([, e]) => e.via === 'code').map(([id]) => `!${id}`)
  writeCookie([...Object.keys(snapshot.found), ...restored])
  if (idb) queueIdb(snapshot)
}

let persistAsked = false
/** Asks the browser not to evict this site's storage. Called after the first achievement. */
function requestPersistence() {
  if (persistAsked) return
  persistAsked = true
  try { void Promise.resolve(navigator.storage?.persist?.()).catch(() => {}) } catch { /* not supported or blocked */ }
}

// --- loading ----------------------------------------------------------------------------------------------------------------------------------

const union = (a: Found, b: Found): Found => {
  const out: Found = { ...a }
  for (const [id, e] of Object.entries(b)) {
    const o = out[id]
    if (!o) { out[id] = e; continue }
    out[id] = {
      found: true, help: Math.max(o.help, e.help), at: o.at && e.at ? Math.min(o.at, e.at) : o.at || e.at,
      ...(o.via === 'code' && e.via === 'code' ? { via: 'code' as const } : {}), // done here in either copy is done here
    }
  }
  return out
}

/**
 * Removes what earlier epochs left behind. It never decides whether a progress copy counts: each copy says that for itself, so a visitor who
 * loses one of the three (the marker below goes with localStorage) still gets the progress back from the other two.
 */
function clearEarlierEpoch() {
  try {
    if (localStorage.getItem(EPOCH_KEY) !== String(EPOCH)) {
      for (const k of EARLIER_STATE) localStorage.removeItem(k)
      localStorage.setItem(EPOCH_KEY, String(EPOCH))
    }
    localStorage.removeItem(LEGACY_LOCAL)
    if (localStorage.getItem(PROGRESS_KEY) !== null && !readLocal()) localStorage.removeItem(PROGRESS_KEY)
  } catch { /* blocked storage: do not make the page fail */ }
  try { sessionStorage.removeItem(LEGACY_SESSION) } catch { /* ignore */ }
  try {
    for (const name of OLD_COOKIE_NAMES) {
      if (document.cookie.split('; ').some((c) => c.startsWith(`${name}=`))) document.cookie = `${name}=; Path=/; SameSite=Lax; Secure; Max-Age=0`
    }
  } catch { /* cookies can be blocked */ }
}

/** Reads what is on this device right now (localStorage, then the cookie) and removes what an earlier epoch left. */
function load() {
  clearEarlierEpoch()
  let rec = readLocal()
  fromCookie = false
  if (!rec) {
    const ids = readCookie()
    const restored = new Set(cookieParts()?.filter((x) => x.startsWith('!')).map((x) => x.slice(1)))
    if (ids?.length) { rec = { schema: SCHEMA, updated: 0, found: Object.fromEntries(ids.map((id) => [id, { found: true as const, at: 0, help: 0, ...(restored.has(id) ? { via: 'code' as const } : {}) }])) }; fromCookie = true }
  }
  state = rec ?? blank()
}

/**
 * Reads IndexedDB (it is asynchronous) and takes it if it is newer than what was loaded, or adds to it when the loaded record has no time of its own.
 * Subscribers hear about any change. Safe to call more than once.
 */
export async function hydrateProgress(): Promise<void> {
  const idb = await readIdb()
  if (!idb) {
    // nothing there (first visit, blocked, or cleared): give it a copy of what we have
    if (Object.keys(state.found).length) { if (fromCookie) persist(); else queueIdb({ ...state }) }
    fromCookie = false
    return
  }
  const before = JSON.stringify(state.found)
  // the ledger brought up to date last is the true one; the cookie carries no balance
  const pace = fromCookie ? idb.pace ?? state.pace : laterPace(state.pace, idb.pace)
  if (fromCookie || idb.updated === state.updated) state = { schema: SCHEMA, updated: Math.max(idb.updated, state.updated), found: union(state.found, idb.found) }
  else if (idb.updated > state.updated) state = idb // it is the newest copy: take it as it is
  // else what we hold is newer: keep it
  if (pace) state = { ...state, pace }
  fromCookie = false
  if (JSON.stringify(state.found) !== before) { persist(false); notify() }
  if (idb.updated !== state.updated || JSON.stringify(idb.found) !== JSON.stringify(state.found) || JSON.stringify(idb.pace) !== JSON.stringify(state.pace)) queueIdb({ ...state })
}

/** For tests: read the saved state again from storage (synchronous places only). */
export function reloadProgress() { load() }

// --- changing it ------------------------------------------------------------------------------------------------------------------------------

/** An achievement was just found. `help` is the hint tier used for it (0 none, 3 the answer). Returns false if it was unknown or already found. */
export function recordAchievement(id: string, help = 0): boolean {
  if (!known(id)) return false
  const had = state.found[id]
  if (had) {
    if (had.via !== 'code') return false
    // carried in by a save code, and now done here: from now on it counts as earned in this browser. It is not newly found
    state = { ...state, updated: bump(), found: { ...state.found, [id]: { found: true, at: had.at, help: Math.max(had.help, Math.min(3, Math.max(0, Math.round(help)))) } } }
    fromCookie = false
    persist()
    notify()
    earned.forEach((f) => f(id))
    return false
  }
  state = { ...state, updated: bump(), found: { ...state.found, [id]: { found: true, at: nextAt(), help: Math.min(3, Math.max(0, Math.round(help))) } } }
  fromCookie = false
  persist()
  requestPersistence()
  notify()
  earned.forEach((f) => f(id))
  return true
}

/** Adds achievements (from a save code) and never removes any. Returns how many were new. */
export function mergeFound(ids: readonly string[]): number {
  const t = nextAt()
  const add = ids.filter((id) => known(id) && !state.found[id])
  if (!add.length) return 0
  state = { ...state, updated: bump(), found: { ...state.found, ...Object.fromEntries(add.map((id, i) => [id, { found: true as const, at: t + i, help: 0, via: 'code' as const }])) } }
  fromCookie = false
  persist()
  requestPersistence()
  notify()
  return add.length
}

/** A finished run starts over from zero (the Remix flush). Clears all three places. */
export function resetProgress() {
  state = { schema: SCHEMA, updated: bump(), found: {}, ...(state.pace ? { pace: state.pace } : {}) } // a new run keeps the balance
  fromCookie = false
  persist()
  notify()
}

load()
/** Resolves once the copy in IndexedDB has been read back. Nothing but an achievement should be saved before it. */
export const progressReady: Promise<void> = hydrateProgress()
