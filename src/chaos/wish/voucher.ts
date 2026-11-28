// The wish voucher: whoever finds everything their device offers (the legendary line is pure luck, so it is optional) is given one voucher
// for a small wish. It is issued once per browser and never again, whatever Remix does afterwards.
//
// This is an honour system and cannot be more than that: the site has no server, progress lives in the visitor's browser and this code is
// public. The code on the voucher is only a label that tells two vouchers apart; the owner logs each claim by hand. The certificate prints
// the 6 months and that Idris may say no; at the owner's wish no other limit is printed. Nothing here is ever sent anywhere: a claim is an email the visitor sends themselves.
import { foundEntry } from '../achievementsStore'
import { isHelped } from '../hintsStore'
import { secretsFor } from '../secretsRegistry'
import { WISH_TEXT, type Lang } from './text'

export const WISH_KEY = 'chaos-wish'
export const WISH_MONTHS = 6
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ' // as in save codes: no I, L, O or U, so a code is hard to misread

export type Voucher = {
  code: string
  /** Local calendar days, YYYY-MM-DD. The voucher is still good on the day it expires. */
  issued: string
  expires: string
  /** No answer from the hint robot was used for anything the voucher needed. */
  clean: boolean
  /** The legendary line had been seen too. */
  legend: boolean
  /** The visitor has closed it at least once. Until then it is still due to be shown (and Remix waits). */
  seen: boolean
}

/** The achievements the voucher needs on this device. */
export const wishNeeds = (keyboard: boolean): string[] => secretsFor(keyboard).filter((s) => !s.wishOptional).map((s) => s.ach)
export const qualifies = (found: readonly string[], keyboard: boolean): boolean => wishNeeds(keyboard).every((a) => found.includes(a))

const two = (n: number) => String(n).padStart(2, '0')
export const dayOf = (d: Date): string => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`
/** The same day some months later; a day that month does not have becomes its last day (31 August + 6 months is the end of February). */
export function addMonths(day: string, months: number): string {
  const [y, m, d] = day.split('-').map(Number)
  const last = new Date(y, m - 1 + months + 1, 0).getDate()
  return dayOf(new Date(y, m - 1 + months, Math.min(d, last)))
}
export const expired = (v: Voucher, now: Date = new Date()): boolean => dayOf(now) > v.expires

/** Six characters from a string (FNV-1a). */
function shortHash(text: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0
  return Array.from({ length: 6 }, (_, i) => ALPHABET[(h >>> (i * 5)) & 31]).join('')
}
const randomSalt = (): string => {
  try { return Array.from(crypto.getRandomValues(new Uint32Array(2))).join('.') } catch { return `${Math.random()}.${Date.now()}` }
}

// --- the one voucher this browser can have ------------------------------------------------------------------------------------------------
let memory: Voucher | null = null // when storage is blocked, the voucher lasts as long as the page does
const listeners = new Set<() => void>()
const isDay = (x: unknown): x is string => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x)

export function loadWish(): Voucher | null {
  try {
    const v = JSON.parse(localStorage.getItem(WISH_KEY) ?? 'null') as Partial<Voucher> | null
    if (v && typeof v.code === 'string' && /^WISH-\d{8}-[0-9A-HJKMNP-TV-Z]{6}$/.test(v.code) && isDay(v.issued) && isDay(v.expires)) {
      return { code: v.code, issued: v.issued, expires: v.expires, clean: v.clean === true, legend: v.legend === true, seen: v.seen === true }
    }
  } catch { /* blocked or damaged: fall back to memory */ }
  return memory
}
function store(v: Voucher) {
  memory = v
  try { localStorage.setItem(WISH_KEY, JSON.stringify(v)) } catch { /* storage can be blocked or full */ }
  listeners.forEach((f) => f())
}
export const subscribeWish = (f: () => void): (() => void) => { listeners.add(f); return () => { listeners.delete(f) } }
/** There is a voucher the visitor has not closed yet. */
export const wishPending = (): boolean => { const v = loadWish(); return !!v && !v.seen }
export const markWishSeen = () => { const v = loadWish(); if (v && !v.seen) store({ ...v, seen: true }) }

/**
 * Gives the voucher if everything needed has been found and this browser never had one. Returns it only when it is new. What only a
 * save code brought in does not count: anyone could write a code holding everything. Doing it here again makes it count.
 */
export function issueWish(all: readonly string[], keyboard: boolean, now: Date = new Date(), salt: string = randomSalt()): Voucher | null {
  const found = all.filter((a) => foundEntry(a)?.via !== 'code')
  if (loadWish() || !qualifies(found, keyboard)) return null
  const issued = dayOf(now)
  const clean = !wishNeeds(keyboard).some((a) => isHelped(a))
  const code = `WISH-${issued.replaceAll('-', '')}-${shortHash(`${issued}|${clean}|${salt}|${[...found].sort().join(',')}`)}`
  const v: Voucher = { code, issued, expires: addMonths(issued, WISH_MONTHS), clean, legend: found.includes('legend'), seen: false }
  store(v)
  return v
}

/** The code ending every sample carries: a claim with it is a test, never a real one. */
export const SAMPLE_END = 'TEST00'
/** What the owner sees after typing votest: a voucher to look at. It is never stored, so it uses up nothing. */
export function sampleVoucher(now: Date = new Date()): Voucher {
  const issued = dayOf(now)
  return { code: `WISH-${issued.replaceAll('-', '')}-${SAMPLE_END}`, issued, expires: addMonths(issued, WISH_MONTHS), clean: true, legend: false, seen: true }
}
export const isSample = (v: Voucher): boolean => v.code.endsWith(`-${SAMPLE_END}`)

/** For tests: forget what is held in memory. */
export const forgetWish = () => { memory = null }

// --- claiming ------------------------------------------------------------------------------------------------------------------------------
export const readableDay = (day: string, lang: Lang): string => {
  const [y, m, d] = day.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString(lang === 'ja' ? 'ja-JP' : 'en-GB', { year: 'numeric', month: 'long', day: 'numeric' })
}
export const claimSubject = (v: Voucher, lang: Lang): string => (isSample(v) ? '[TEST] ' : '') + WISH_TEXT.mailSubject[lang].replace('{code}', v.code)
export function claimBody(v: Voucher, lang: Lang): string {
  return (isSample(v) ? `${WISH_TEXT.sampleMail[lang]}\n\n` : '') + WISH_TEXT.mailBody[lang]
    .replace('{code}', v.code)
    .replace('{issued}', v.issued)
    .replace('{expires}', v.expires)
    .replace('{solved}', (v.clean ? WISH_TEXT.clean : WISH_TEXT.helped)[lang])
}
/** The same email, already written, in Gmail's own window: for a computer with no mail app, where a mailto: link does nothing at all. */
export const gmailLink = (v: Voucher, to: string, lang: Lang): string =>
  `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(to)}&su=${encodeURIComponent(claimSubject(v, lang))}&body=${encodeURIComponent(claimBody(v, lang))}`
export const claimLink = (v: Voucher, to: string, lang: Lang): string =>
  `mailto:${to}?subject=${encodeURIComponent(claimSubject(v, lang))}&body=${encodeURIComponent(claimBody(v, lang).replaceAll('\n', '\r\n'))}`
