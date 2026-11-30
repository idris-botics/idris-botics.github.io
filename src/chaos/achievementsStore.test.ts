import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { COOKIE_NAME, PROGRESS_KEY, SCHEMA, foundEntry, foundIds, mergeFound, migrate, recordAchievement, reloadProgress, resetProgress, subscribeProgress, earnedHere, forgetPace, hydrateProgress, onAchievementEarned, progressWritesDone, savedPace, storePace } from './achievementsStore'
import { ACH_TOTAL, SECRETS } from './secretsRegistry'
import { EPOCH } from './epoch'

const mem = () => {
  const m = new Map<string, string>()
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v) }, removeItem: (k: string) => { m.delete(k) } }
}
// a tiny cookie jar: it understands name=value and Max-Age=0 (delete), which is all the store uses
const jar = () => {
  const c = new Map<string, string>()
  const o = { writes: [] as string[] }
  return Object.defineProperties(o, {
    cookie: {
      get: () => [...c].map(([k, v]) => `${k}=${v}`).join('; '),
      set: (s: string) => { o.writes.push(s); const [kv, ...attrs] = s.split('; '); const [k, v] = [kv.slice(0, kv.indexOf('=')), kv.slice(kv.indexOf('=') + 1)]; if (attrs.includes('Max-Age=0')) c.delete(k); else c.set(k, v) },
    },
  }) as { writes: string[]; cookie: string }
}
const g = globalThis as unknown as { sessionStorage: ReturnType<typeof mem>; localStorage: ReturnType<typeof mem>; document: ReturnType<typeof jar> }
const OLD = ['moon', 'roll', 'letters', 'sim', 'finale', 'rick', 'moonup', 'crash', 'moon3', 'evicted']

beforeEach(() => {
  g.sessionStorage = mem()
  g.localStorage = mem()
  g.document = jar()
  reloadProgress()
  resetProgress()
  g.localStorage = mem()
  g.document = jar()
})

describe('migrate (old formats become the current one)', () => {
  it('reads an old-format state: a bare list of ids, and the old { v, list, keep } hand-over', () => {
    const a = migrate(OLD)!
    expect(Object.keys(a.found)).toEqual(OLD)
    expect(a.schema).toBe(SCHEMA)
    expect(a.found.moon).toMatchObject({ found: true, help: 0 })
    expect(a.found.moon.at).toBeLessThan(a.found.evicted.at) // the order they were found in is kept
    const b = migrate({ v: 4, list: OLD, keep: true })!
    expect(Object.keys(b.found)).toEqual(OLD)
  })
  it('keeps only ids that still exist: a removed id is dropped, nothing else is', () => {
    const s = migrate({ schema: 1, updated: 5, found: { moon: { found: true, at: 1, help: 0 }, 'long-gone': { found: true, at: 2, help: 0 }, coffee: { found: true, at: 3, help: 3 }, constructor: { found: true, at: 4, help: 0 } } })!
    expect(Object.keys(s.found).sort()).toEqual(['coffee', 'moon'])
    expect(s.found.coffee.help).toBe(3)
    expect(migrate(['moon', 'a-secret-that-was-removed'])!.found).not.toHaveProperty('a-secret-that-was-removed')
  })
  it('a registry with a new id: old progress stays, the new one is simply not found yet, and the count is x / N', () => {
    // a save made when only the first 10 secrets existed
    const first10 = SECRETS.slice(0, 10).map((s) => s.ach)
    g.localStorage.setItem(PROGRESS_KEY, JSON.stringify({ epoch: EPOCH, schema: 1, updated: 1, found: Object.fromEntries(first10.map((a, i) => [a, { found: true, at: i, help: 0 }])) }))
    reloadProgress()
    expect(foundIds()).toEqual(first10)
    expect(foundIds().length).toBeLessThanOrEqual(ACH_TOTAL)
    expect(foundIds().includes(SECRETS[ACH_TOTAL - 1].ach)).toBe(false)
    expect(recordAchievement(SECRETS[ACH_TOTAL - 1].ach)).toBe(true)
    expect(foundIds()).toHaveLength(11)
  })
  it('repairs odd values and ignores things that are not progress', () => {
    expect(migrate(null)).toBeNull()
    expect(migrate('nope')).toBeNull()
    expect(migrate({ schema: 1, found: 'x' })).toBeNull()
    const s = migrate({ schema: 1, found: { moon: { found: true, at: 'soon', help: 99 }, roll: null } })!
    expect(s.found.moon).toEqual({ found: true, at: 0, help: 3 })
    expect(s.found.roll).toEqual({ found: true, at: 0, help: 0 })
  })
  it('reads a record from a newer build as far as it can', () => {
    const s = migrate({ schema: 9, updated: 3, found: { moon: { found: true, at: 1, help: 0 } }, extra: 1 })!
    expect(Object.keys(s.found)).toEqual(['moon'])
  })
})

describe('progress store', () => {
  it('starts at zero', () => { expect(foundIds()).toEqual([]) })

  it('lasts: found achievements come back after a reload', () => {
    recordAchievement('moon', 0)
    recordAchievement('coffee', 3)
    reloadProgress()
    expect(foundIds()).toEqual(['moon', 'coffee'])
    expect(foundEntry('coffee')).toMatchObject({ found: true, help: 3 })
    expect(foundEntry('moon')!.at).toBeGreaterThan(0)
  })

  it('removes the lists an older build left: they are from before this epoch', () => {
    g.sessionStorage.setItem('achievements-state', JSON.stringify({ v: 1, list: OLD, keep: false }))
    g.localStorage.setItem('achievements', JSON.stringify(['cv']))
    reloadProgress()
    expect(foundIds()).toEqual([])
    expect(g.localStorage.getItem('achievements')).toBeNull()
    expect(g.sessionStorage.getItem('achievements-state')).toBeNull()
  })

  it('ignores a broken stored value', () => {
    g.localStorage.setItem(PROGRESS_KEY, '{nope')
    reloadProgress()
    expect(foundIds()).toEqual([])
  })

  it('writes the cookie: only the found ids, one year, Lax, Secure', () => {
    recordAchievement('moon'); recordAchievement('roll')
    const w = g.document.writes.at(-1)!
    expect(w).toContain(`${COOKIE_NAME}=moon.roll`)
    expect(w).toMatch(/Max-Age=31536000/); expect(w).toMatch(/SameSite=Lax/); expect(w).toMatch(/Secure/)
    expect(w).not.toMatch(/\d{10,}/) // no timestamps in it
  })

  it('starts everyone from zero: copies saved before this epoch are ignored and cleared, but a voucher stays', () => {
    g.document.cookie = 'chaos_progress=survived-crawl.moon.~rs_htj9i'
    g.document.cookie = 'chaos_progress_2=survived-crawl.moon'
    g.localStorage.setItem(PROGRESS_KEY, JSON.stringify({ schema: 1, updated: 9, found: { moon: { found: true, at: 1, help: 0 } }, pace: { b: 42.5, at: 1, d: '2026-11-20', s: [], w: 0 } }))
    for (const k of ['chaos-sudo', 'chaos-remix', 'chaos-remix-runs', 'chaos-wish']) g.localStorage.setItem(k, '1')
    reloadProgress()
    expect(foundIds()).toEqual([])
    expect(savedPace()).toBeUndefined()
    expect(g.document.cookie).toBe('')
    expect(g.localStorage.getItem(PROGRESS_KEY)).toBeNull()
    expect(['chaos-sudo', 'chaos-remix', 'chaos-remix-runs'].map((k) => g.localStorage.getItem(k))).toEqual([null, null, null])
    expect(g.localStorage.getItem('chaos-wish')).toBe('1')
  })

  it('clears the console and Remix state only once', () => {
    reloadProgress()
    g.localStorage.setItem('chaos-remix', '1')
    reloadProgress()
    expect(g.localStorage.getItem('chaos-remix')).toBe('1')
  })

  it('falls back to the cookie when localStorage was cleared', () => {
    recordAchievement('moon'); recordAchievement('cat')
    g.localStorage = mem()
    reloadProgress()
    expect(foundIds().sort()).toEqual(['cat', 'moon'])
  })

  it('merging adds and never removes; it reports how many were new and skips unknown ids', () => {
    recordAchievement('moon')
    expect(mergeFound(['moon', 'roll', 'omae', 'not-a-secret'])).toBe(2)
    expect(foundIds().sort()).toEqual(['moon', 'omae', 'roll'])
    expect(mergeFound(['moon'])).toBe(0)
    expect(mergeFound([])).toBe(0)
  })

  it('an unknown or repeated id is not recorded', () => {
    expect(recordAchievement('nope')).toBe(false)
    expect(recordAchievement('constructor')).toBe(false)
    expect(recordAchievement('moon')).toBe(true)
    expect(recordAchievement('moon')).toBe(false)
  })

  it('a finished run can reset it, in every place', () => {
    recordAchievement('moon')
    resetProgress()
    expect(foundIds()).toEqual([])
    reloadProgress()
    expect(foundIds()).toEqual([])
    expect(g.document.cookie).toBe('')
  })

  it('tells subscribers when progress changes', () => {
    let n = 0
    const off = subscribeProgress(() => { n++ })
    recordAchievement('moon'); mergeFound(['roll']); resetProgress()
    off(); recordAchievement('coffee')
    expect(n).toBe(3)
  })

  it('never breaks when storage and cookies throw', () => {
    const boom = () => { throw new Error('blocked') }
    g.localStorage = { getItem: boom, setItem: boom, removeItem: boom } as unknown as ReturnType<typeof mem>
    g.sessionStorage = g.localStorage
    Object.defineProperty(g, 'document', { value: { get cookie() { return boom() }, set cookie(_v: string) { boom() } }, configurable: true, writable: true })
    expect(() => reloadProgress()).not.toThrow()
    expect(recordAchievement('moon')).toBe(true) // it still works for this visit
    expect(foundIds()).toEqual(['moon'])
    expect(mergeFound(['roll'])).toBe(1)
    expect(() => resetProgress()).not.toThrow()
  })
})

// a tiny IndexedDB: enough of open, get and put for the store
const fakeIdb = () => {
  const data = new Map<string, unknown>()
  const soon = (f: () => void) => { setTimeout(f, 0) }
  const db = {
    createObjectStore: () => {}, close: () => {},
    transaction: () => {
      const tx: { oncomplete?: () => void; objectStore: () => unknown } = {
        objectStore: () => ({
          get: (k: string) => { const r: { result?: unknown; onsuccess?: () => void } = {}; soon(() => { r.result = data.get(k); r.onsuccess?.() }); return r },
          put: (v: unknown, k: string) => { data.set(k, structuredClone(v)); soon(() => tx.oncomplete?.()) },
        }),
      }
      return tx
    },
  }
  return { data, indexedDB: { open: () => { const r: { result: typeof db; onsuccess?: () => void } = { result: db }; soon(() => r.onsuccess?.()); return r } } }
}

describe('the usage ledger travels with the progress record', () => {
  const pace = (b: number, at = Date.parse('2026-11-20T10:00:00Z')) => ({ b, at, d: '2026-11-20', s: ['project:pid'], w: 1 })
  const idb = () => { const f = fakeIdb(); (globalThis as unknown as { indexedDB: unknown }).indexedDB = f.indexedDB; return f }
  afterEach(() => { delete (globalThis as unknown as { indexedDB?: unknown }).indexedDB })

  it('is added to an existing record without resetting anything', () => {
    g.localStorage.setItem(PROGRESS_KEY, JSON.stringify({ epoch: EPOCH, schema: 1, updated: 7, found: { moon: { found: true, at: 1, help: 2 } } }))
    reloadProgress()
    expect(savedPace()).toBeUndefined()
    storePace(pace(70))
    reloadProgress()
    expect(foundIds()).toEqual(['moon'])
    expect(foundEntry('moon')).toMatchObject({ at: 1, help: 2 })
    expect(savedPace()).toEqual(pace(70))
    expect(JSON.parse(g.localStorage.getItem(PROGRESS_KEY)!).updated, 'saving a balance does not make this copy look newer').toBe(7)
    expect(g.localStorage.getItem(PROGRESS_KEY)).not.toContain('token')
  })

  it('keeps pace in localStorage and IndexedDB, never in the cookie', async () => {
    const f = idb()
    recordAchievement('moon')
    storePace(pace(42.5))
    await progressWritesDone()
    expect(JSON.parse(g.localStorage.getItem(PROGRESS_KEY)!).pace.b).toBe(42.5)
    expect((f.data.get('progress') as { pace: { b: number } }).pace.b).toBe(42.5)
    expect(g.document.cookie).toContain('moon')
    expect(g.document.cookie).not.toMatch(/~[0-9a-z]+_[0-9a-z]+/)
    // only the cookie left: achievements survive, the balance restarts
    g.localStorage = mem()
    ;(globalThis as unknown as { indexedDB?: unknown }).indexedDB = undefined
    reloadProgress()
    expect(savedPace()).toBeUndefined()
    expect(foundIds()).toEqual(['moon'])
    // localStorage cleared, IndexedDB kept: the whole ledger, which wins over the cookie's bare balance
    ;(globalThis as unknown as { indexedDB: unknown }).indexedDB = f.indexedDB
    g.localStorage = mem()
    reloadProgress()
    await hydrateProgress()
    expect(savedPace()).toEqual(pace(42.5))
    expect(foundIds()).toEqual(['moon'])
  })

  it('takes whichever copy was brought up to date last, and keeps it over a copy without one', async () => {
    const f = idb()
    recordAchievement('moon')
    storePace(pace(60))
    await progressWritesDone()
    const stored = f.data.get('progress') as { pace: unknown }
    stored.pace = pace(9, pace(0).at + 60_000)
    await hydrateProgress()
    expect(savedPace()!.b).toBe(9)
    delete (stored as { pace?: unknown }).pace
    await hydrateProgress()
    expect(savedPace()!.b).toBe(9)
  })

  it('survives the end of a run, and the owner can drop it', () => {
    storePace(pace(12))
    resetProgress()
    expect(savedPace()!.b).toBe(12)
    forgetPace(); resetProgress(); reloadProgress()
    expect(savedPace()).toBeUndefined()
  })

  it('tells who asked when an achievement is earned here, not when a save code brings it', () => {
    const got: string[] = []
    const off = onAchievementEarned((id) => got.push(id))
    recordAchievement('moon'); mergeFound(['roll'])
    off()
    expect(got).toEqual(['moon'])
  })
})

describe('the reset judges each saved copy on its own', () => {
  const idb = () => { const f = fakeIdb(); (globalThis as unknown as { indexedDB: unknown }).indexedDB = f.indexedDB; return f }
  afterEach(() => { delete (globalThis as unknown as { indexedDB?: unknown }).indexedDB })

  it('losing all of localStorage costs nothing: IndexedDB and the cookie are not touched', async () => {
    const f = idb()
    recordAchievement('moon', 3); recordAchievement('cat')
    await progressWritesDone()
    g.localStorage = mem()
    reloadProgress()
    await hydrateProgress()
    await progressWritesDone()
    expect(foundIds()).toEqual(['moon', 'cat'])
    expect(foundEntry('moon')!.help, 'the full record came back, not only the ids').toBe(3)
    expect(g.document.cookie).toContain('moon.cat')
    expect(Object.keys((f.data.get('progress') as { found: object }).found)).toEqual(['moon', 'cat'])
  })

  it('an IndexedDB copy from before this epoch does not bring anything back', async () => {
    const f = idb()
    f.data.set('progress', { schema: 1, updated: Date.now() + 100000, found: { moon: { found: true, at: 1, help: 0 } }, pace: { b: 5, at: 1, d: '2026-11-20', s: [], w: 0 } })
    reloadProgress()
    await hydrateProgress()
    expect(foundIds()).toEqual([])
    expect(savedPace()).toBeUndefined()
  })
})

describe('what a save code brings in', () => {
  it('counts as found, but not as earned here until it is done here', () => {
    recordAchievement('moon')
    expect(mergeFound(['moon', 'roll'])).toBe(1)
    expect(foundIds().sort()).toEqual(['moon', 'roll'])
    expect(earnedHere('moon'), 'already earned: a code does not take that away').toBe(true)
    expect(earnedHere('roll')).toBe(false)
    const got: string[] = []
    const off = onAchievementEarned((id) => got.push(id))
    let told = 0
    const quiet = subscribeProgress(() => { told++ })
    expect(recordAchievement('roll', 2), 'not newly found').toBe(false)
    off(); quiet()
    expect(earnedHere('roll')).toBe(true)
    expect(foundEntry('roll')).toMatchObject({ help: 2 })
    expect([got, told]).toEqual([['roll'], 1])
    expect(recordAchievement('roll')).toBe(false)
    expect(told).toBe(1)
  })
  it('keeps the mark after a reload, and when only the cookie is left', () => {
    mergeFound(['cat'])
    recordAchievement('moon')
    reloadProgress()
    expect([earnedHere('cat'), earnedHere('moon')]).toEqual([false, true])
    g.localStorage = mem()
    reloadProgress()
    expect(foundIds().sort()).toEqual(['cat', 'moon'])
    expect([earnedHere('cat'), earnedHere('moon')]).toEqual([false, true])
  })
  it('is not turned into an earned one by a stored value that says something else', () => {
    expect(migrate({ schema: 1, updated: 1, found: { cat: { found: true, at: 1, help: 0, via: 'code' } } })!.found.cat.via).toBe('code')
    expect(migrate({ schema: 1, updated: 1, found: { cat: { found: true, at: 1, help: 0, via: 'nonsense' } } })!.found.cat).not.toHaveProperty('via')
  })
})
