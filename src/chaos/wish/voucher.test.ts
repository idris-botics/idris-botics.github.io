import { beforeEach, describe, expect, it } from 'vitest'
import { links } from '../../content'
import { markHelped } from '../hintsStore'
import { SECRETS, nextToHint, secretsFor, totalFor } from '../secretsRegistry'
import { WISH_TEXT } from './text'
import { WISH_KEY, addMonths, claimBody, claimLink, claimSubject, dayOf, expired, forgetWish, gmailLink, isSample, issueWish, loadWish, markWishSeen, qualifies, sampleVoucher, subscribeWish, wishNeeds, wishPending } from './voucher'

const mem = () => {
  const m = new Map<string, string>()
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v) }, removeItem: (k: string) => { m.delete(k) } }
}
const g = globalThis as unknown as { localStorage: ReturnType<typeof mem> }
beforeEach(() => { g.localStorage = mem(); forgetWish() })

const all = (keyboard: boolean) => secretsFor(keyboard).map((s) => s.ach)
const needed = (keyboard: boolean) => all(keyboard).filter((a) => a !== 'legend')
const NOW = new Date(2026, 10, 27, 15, 0) // 27 November 2026, local time

describe('who qualifies', () => {
  it('needs everything the device offers except the legendary line', () => {
    expect(SECRETS.filter((s) => s.wishOptional).map((s) => s.ach)).toEqual(['legend'])
    expect(wishNeeds(true)).toHaveLength(totalFor(true) - 1)
    expect(wishNeeds(false)).toHaveLength(totalFor(false) - 1)
    for (const keyboard of [true, false]) {
      expect(qualifies(needed(keyboard), keyboard)).toBe(true)
      expect(qualifies(all(keyboard), keyboard)).toBe(true)
      for (const missing of needed(keyboard)) expect(qualifies(all(keyboard).filter((a) => a !== missing), keyboard), `${missing} missing`).toBe(false)
    }
  })
  it('a computer needs the keyboard secrets too; a phone does not', () => {
    expect(qualifies(needed(false), false)).toBe(true)
    expect(qualifies(needed(false), true)).toBe(false)
  })
  it('leaving the legendary line out locks nothing else: "Asked nicely" can still be earned', () => {
    // when it is the only thing left besides the legendary line, it is what the hint robot offers, which plays the clip that awards it
    for (const keyboard of [true, false]) {
      expect(nextToHint(all(keyboard).filter((a) => a !== 'legend' && a !== 'asked'), secretsFor(keyboard))?.ach).toBe('asked')
    }
  })
})

describe('issuing', () => {
  it('is not issued before everything is found', () => {
    expect(issueWish(needed(true).slice(1), true, NOW)).toBeNull()
    expect(loadWish()).toBeNull()
    expect(wishPending()).toBe(false)
  })
  it('gives a dated code, valid for six months, waiting to be seen', () => {
    const v = issueWish(needed(true), true, NOW, 'salt')!
    expect(v.code).toMatch(/^WISH-20261127-[0-9A-HJKMNP-TV-Z]{6}$/)
    expect(v).toMatchObject({ issued: '2026-11-27', expires: '2027-05-27', clean: true, legend: false, seen: false })
    expect(loadWish()).toEqual(v)
    expect(wishPending()).toBe(true)
    markWishSeen()
    expect(wishPending()).toBe(false)
    expect(loadWish()).toEqual({ ...v, seen: true })
  })
  it('tells two vouchers issued on the same day apart', () => {
    const a = issueWish(needed(true), true, NOW, 'one')!.code
    g.localStorage = mem(); forgetWish()
    expect(issueWish(needed(true), true, NOW, 'two')!.code).not.toBe(a)
  })
  it('is issued once: never again, in a later run or after it expires', () => {
    const first = issueWish(needed(true), true, NOW)!
    markWishSeen()
    expect(issueWish(all(true), true, NOW)).toBeNull()
    expect(issueWish(needed(true), true, new Date(2028, 0, 1))).toBeNull()
    expect(loadWish()!.code).toBe(first.code)
  })
  it('still works, once, when storage is blocked', () => {
    g.localStorage = { getItem: () => { throw new Error('blocked') }, setItem: () => { throw new Error('blocked') }, removeItem: () => {} }
    const v = issueWish(needed(false), false, NOW)!
    expect(loadWish()).toEqual(v)
    expect(issueWish(needed(false), false, NOW)).toBeNull()
  })
  it('ignores a damaged record', () => {
    for (const bad of ['{', '{"code":"nope"}', '[]', '7', '"WISH"']) {
      g.localStorage.setItem(WISH_KEY, bad)
      expect(loadWish(), bad).toBeNull()
    }
  })
  it('tells listeners', () => {
    let n = 0
    const off = subscribeWish(() => n++)
    issueWish(needed(true), true, NOW)
    markWishSeen()
    markWishSeen()
    off()
    expect(n).toBe(2)
  })
  it('records that the legendary line was seen too', () => {
    expect(issueWish(all(true), true, NOW)!.legend).toBe(true)
  })
})

describe('solved clean or with help', () => {
  it('help saved with an achievement counts, from the answer tier only (the same rule as SOLVED WITH HELP)', async () => {
    // hintsStore reads the saved progress, so put the help there
    const { recordAchievement, reloadProgress, resetProgress } = await import('../achievementsStore')
    ;(globalThis as unknown as { sessionStorage: unknown }).sessionStorage = mem()
    ;(globalThis as unknown as { document: unknown }).document = { cookie: '' }
    reloadProgress(); resetProgress()
    recordAchievement('cat', 2)
    expect(issueWish(needed(true), true, NOW)!.clean).toBe(true)
    g.localStorage = mem(); forgetWish(); resetProgress()
    recordAchievement('coffee', 3)
    expect(issueWish(needed(true), true, NOW)!.clean).toBe(false)
    resetProgress()
  })
  it('an answer shown this visit counts too, but not one for the optional line', () => {
    markHelped('legend')
    expect(issueWish(needed(true), true, NOW)!.clean).toBe(true)
    g.localStorage = mem(); forgetWish()
    markHelped('omae')
    expect(issueWish(needed(true), true, NOW)!.clean).toBe(false)
  })
})

describe('dates', () => {
  it('adds months, and uses the last day of a month that is too short', () => {
    expect(addMonths('2026-11-27', 6)).toBe('2027-05-27')
    expect(addMonths('2026-08-31', 6)).toBe('2027-02-28')
    expect(addMonths('2027-08-29', 6)).toBe('2028-02-29')
    expect(addMonths('2026-07-01', 6)).toBe('2027-01-01')
    expect(addMonths('2026-12-31', 6)).toBe('2027-06-30')
  })
  it('is good through its last day and expired the next', () => {
    const v = issueWish(needed(true), true, NOW)!
    expect(expired(v, new Date(2027, 4, 27, 23, 59))).toBe(false)
    expect(expired(v, new Date(2027, 4, 28, 0, 1))).toBe(true)
  })
  it('uses the local calendar day', () => { expect(dayOf(new Date(2027, 0, 5, 0, 30))).toBe('2027-01-05') })
})

describe('the sample (votest)', () => {
  it('looks like a voucher, says it is a test everywhere, and uses nothing up', () => {
    const v = sampleVoucher(NOW)
    expect(v.code).toBe('WISH-20261127-TEST00')
    expect(isSample(v)).toBe(true)
    expect(claimSubject(v, 'en')).toBe('[TEST] Wish claim WISH-20261127-TEST00')
    expect(claimBody(v, 'en').startsWith('(A test voucher: not a real claim.)')).toBe(true)
    expect(loadWish()).toBeNull() // never stored
    expect(wishPending()).toBe(false)
    const real = issueWish(needed(true), true, NOW)! // the real one is still to be had
    expect(isSample(real)).toBe(false)
    expect(claimSubject(real, 'en')).not.toContain('TEST')
  })
})

describe('the words and the claim email', () => {
  it('carries the owner\'s words exactly', () => {
    expect(WISH_TEXT.text.en).toBe('All achievements found. Idris now owes you one small wish. The robot witnessed it.')
    expect(WISH_TEXT.fine.en).toBe('Reasonable, legal and Idris-sized. No wishing for more wishes. Idris may say no. Valid for 6 months.')
    expect(WISH_TEXT.tease.en).toBe('??? a prize for the thorough.')
    expect(WISH_TEXT.clean.en).toBe('Solved clean')
    expect(WISH_TEXT.helped.en).toBe('Solved with help')
    expect(Object.keys(WISH_TEXT), 'no line of limits beside the fine print: the owner had it removed').not.toContain('limits')
  })
  it('opens an email to the owner with the code and the date filled in, and asks the question', () => {
    const v = issueWish(needed(true), true, NOW, 'salt')!
    for (const lang of ['en', 'ja'] as const) {
      const url = new URL(claimLink(v, links.email, lang))
      expect(url.protocol).toBe('mailto:')
      expect(url.pathname).toBe('idris.connected@gmail.com')
      const q = new URLSearchParams(url.search.replaceAll('+', '%2B'))
      expect(q.get('subject')).toContain(v.code)
      expect(q.get('body')).toContain(v.code)
      expect(q.get('body')).toContain('2026-11-27')
      expect(q.get('body')).toContain('2027-05-27')
      expect(q.get('body')).not.toMatch(/\{\w+\}/)
    }
    expect(claimBody(v, 'en')).toContain('Which secret took you longest?')
    expect(claimBody({ ...v, clean: true }, 'en')).toContain('Solved clean')
    expect(claimBody({ ...v, clean: false }, 'en')).toContain('Solved with help')
  })
  it('has every line in both languages, with no em dash', () => {
    for (const [k, t] of Object.entries(WISH_TEXT)) {
      expect(t.en.trim().length, k).toBeGreaterThan(0)
      expect(t.ja.trim().length, k).toBeGreaterThan(0)
      expect(t.en + t.ja, k).not.toContain(String.fromCharCode(0x2014))
    }
  })
})

describe('with no mail app', () => {
  it('opens the same email, already written, in Gmail', () => {
    const v = issueWish(needed(true), true, NOW, 'gmail')!
    const u = new URL(gmailLink(v, links.email, 'en'))
    expect(u.origin + u.pathname).toBe('https://mail.google.com/mail/')
    expect([u.searchParams.get('view'), u.searchParams.get('to'), u.searchParams.get('su'), u.searchParams.get('body')]).toEqual(['cm', links.email, claimSubject(v, 'en'), claimBody(v, 'en')])
  })
  it('keeps a test voucher marked as one there too', () => {
    expect(new URL(gmailLink(sampleVoucher(NOW), links.email, 'en')).searchParams.get('su')).toMatch(/^\[TEST\] /)
  })
})

describe('save codes', () => {
  it('a code holding everything earns no voucher; the last one done here does, once all the rest were done here too', async () => {
    const { mergeFound, recordAchievement, reloadProgress, resetProgress } = await import('../achievementsStore')
    ;(globalThis as unknown as { sessionStorage: unknown }).sessionStorage = mem()
    ;(globalThis as unknown as { document: unknown }).document = { cookie: '' }
    reloadProgress(); resetProgress()
    mergeFound(all(true))
    expect(issueWish(all(true), true, NOW)).toBeNull()
    expect(loadWish()).toBeNull()
    const need = needed(true)
    for (const id of need.slice(0, -1)) recordAchievement(id)
    expect(issueWish(all(true), true, NOW), 'one still only restored').toBeNull()
    recordAchievement(need.at(-1)!)
    const v = issueWish(all(true), true, NOW)!
    expect(v.code).toMatch(/^WISH-/)
    expect(v.legend, 'the legendary line was only restored').toBe(false)
    resetProgress()
  })
})
