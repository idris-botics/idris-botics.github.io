import { describe, expect, it } from 'vitest'
import { TOKENS } from './config'
import { afterPaid, atLimit, canPay, charge, dayOf, earnFirst, earnRepeat, freshPace, multiplier, newVisit, price, readPace, settle, used, warningDue, welcome, payable } from './ledger'

const HOUR = 3600_000
const T0 = new Date(2026, 10, 27, 10, 0).getTime()
const at = (b: number) => ({ ...freshPace(T0), b })

describe('a first visit', () => {
  it('starts at the START balance, with nothing seen', () => {
    expect(freshPace(T0)).toEqual({ b: TOKENS.START, at: T0, d: dayOf(T0), s: [], w: 0 })
    expect(used(freshPace(T0))).toBe(100 - TOKENS.START)
  })
  it('what happened before the ledger existed pays nothing later', () => {
    const p = freshPace(T0, ['ach:moon'])
    expect(earnFirst(p, 'ach:moon', 10)).toEqual({ pace: p, repeat: true })
  })
})

describe('coming back by the wall clock', () => {
  it('12 hours give 50 points, 24 hours give a full balance', () => {
    expect(settle(at(0), T0 + 12 * HOUR).b).toBeCloseTo(50, 5)
    expect(settle(at(0), T0 + 24 * HOUR).b).toBe(100)
    expect(settle(at(0), T0 + 240 * HOUR).b).toBe(100)
    expect(settle(at(30), T0 + 6 * HOUR).b).toBeCloseTo(55, 5)
  })
  it('a clock that goes backwards takes nothing and gives nothing, and does not pay twice afterwards', () => {
    const back = settle(at(40), T0 - 48 * HOUR)
    expect(back.b).toBe(40)
    expect(back.at).toBe(T0 - 48 * HOUR)
    expect(settle(back, T0 - 48 * HOUR + 12 * HOUR).b).toBeCloseTo(90, 5)
  })
  it('the first visit of a later day adds the welcome, once, and never for an earlier day', () => {
    const next = welcome(at(20), T0 + 24 * HOUR)
    expect(next.b).toBe(20 + TOKENS.DAILY_WELCOME)
    expect(welcome(next, T0 + 25 * HOUR).b).toBe(next.b)
    expect(welcome(next, T0).b).toBe(next.b)
    expect(welcome(at(95), T0 + 24 * HOUR).b).toBe(100)
  })
})

describe('earning', () => {
  it('a first pays once per id and is capped', () => {
    let p = at(50)
    const one = earnFirst(p, 'project:pid', TOKENS.EARN.project)
    expect(one.repeat).toBe(false)
    expect(one.pace.b).toBe(62)
    expect(earnFirst(one.pace, 'project:pid', TOKENS.EARN.project)).toEqual({ pace: one.pace, repeat: true })
    p = earnFirst(at(95), 'x', 12).pace
    expect(p.b).toBe(100)
  })
  it('repeats fade: half a point, at most 3 a minute and 15 a visit', () => {
    let p = at(10), v = newVisit()
    for (let i = 0; i < 100; i++) ({ pace: p, visit: v } = earnRepeat(p, v, T0 + i * 100))
    expect(p.b).toBeCloseTo(13, 5) // spam in ten seconds: the minute's limit
    for (let m = 1; m <= 20; m++) for (let i = 0; i < 40; i++) ({ pace: p, visit: v } = earnRepeat(p, v, T0 + m * 61_000 + i * 100))
    expect(p.b).toBeCloseTo(25, 5) // the visit's limit
    ;({ pace: p } = earnRepeat(p, newVisit(), T0 + 99 * 60_000))
    expect(p.b).toBeCloseTo(25.5, 5) // a new visit starts its own count
  })
})

describe('prices that rise with haste', () => {
  it('each paid command multiplies the next by 1.25, up to 2', () => {
    let v = newVisit()
    const seen: number[] = []
    for (let i = 0; i < 6; i++) { seen.push(Number(price(8, v, T0 + i).toFixed(3))); v = afterPaid(v, T0 + i) }
    expect(seen).toEqual([8, 10, 12.5, 15.625, 16, 16])
  })
  it('and falls by 0.1 for every 30 quiet seconds, never under 1', () => {
    let v = newVisit()
    for (let i = 0; i < 6; i++) v = afterPaid(v, T0)
    expect(multiplier(v, T0)).toBe(2)
    expect(multiplier(v, T0 + 29_000)).toBe(2)
    expect(multiplier(v, T0 + 30_000)).toBeCloseTo(1.9, 5)
    expect(multiplier(v, T0 + 150_000)).toBeCloseTo(1.5, 5)
    expect(multiplier(v, T0 + 3600_000)).toBe(1)
  })
  it('free things stay free', () => {
    let v = newVisit()
    for (let i = 0; i < 6; i++) v = afterPaid(v, T0)
    expect(price(0, v, T0)).toBe(0)
    expect(canPay(at(0), 0)).toBe(true)
  })
})

describe('paying, and running out', () => {
  it('charges without going under zero, and refuses what cannot be covered', () => {
    expect(canPay(at(4), 4)).toBe(true)
    expect(canPay(at(3.9), 4)).toBe(false)
    expect(charge(at(4), 9).b).toBe(0)
  })
  it('in installments: the stages of a price add up to it, and the next one can fail', () => {
    const stages = TOKENS.STAGES_AT.rick.length + 1
    const part = TOKENS.EFFECT.rick / stages
    let p = at(part * 2)
    expect(canPay(p, part)).toBe(true); p = charge(p, part)
    expect(canPay(p, part)).toBe(true); p = charge(p, part)
    expect(canPay(p, part)).toBe(false) // it stops before the third
  })
  it('the meter says 100% only when nothing more can be paid', () => {
    expect(used(at(100))).toBe(0)
    expect(used(at(38))).toBe(62)
    expect(used(at(0.6))).toBe(99)
    expect(used(at(0.4))).toBe(100)
    expect(atLimit(at(0.4))).toBe(true)
    expect(atLimit(at(0.5))).toBe(false)
  })
  it('each warning is given once, only the highest newly reached, and again after a refill', () => {
    let p = at(25)
    const levels: number[] = []
    for (const b of [25, 20, 18, 12, 5, 3, 0, 0]) { const r = warningDue({ ...p, b }); p = r.pace; levels.push(r.level) }
    expect(levels).toEqual([0, 1, 0, 0, 2, 0, 3, 0])
    expect(warningDue({ ...p, b: 18 }).level).toBe(0) // a little back is not a refill
    p = earnFirst({ ...p, b: 25 }, 'x', 12).pace // 63% used: under the line again
    expect(p.w).toBe(0)
    expect(warningDue({ ...p, b: 0 }).level).toBe(3) // straight to the limit: one line
  })
  it('reads a stored ledger safely', () => {
    expect(readPace(null)).toBeNull()
    expect(readPace({ b: 'many', at: 1 })).toBeNull()
    expect(readPace({ b: 500, at: 1, d: 3, s: [1, 'a'], w: 9 })).toEqual({ b: 100, at: 1, d: '', s: ['a'], w: 3 })
  })
})

describe('what a command actually takes', () => {
  const at = (b: number) => ({ ...freshPace(0), b })
  it('is today\'s price when it can be paid', () => { expect(payable(at(10), 4.5, 3)).toBe(4.5) })
  it('lets a built-in or a guess take what is left when only the surcharge is in the way, so the limit is reached', () => {
    expect(payable(at(0.8), 1, 0.5)).toBe(0.8)
    expect(payable(at(1.2), 2, 1)).toBe(1.2)
    expect(atLimit(charge(at(0.8), payable(at(0.8), 1, 0.5)!))).toBe(true)
  })
  it('refuses a bigger command that cannot be paid in full, and anything without its plain price', () => {
    expect(payable(at(4), 4.7, 4.7)).toBeNull()
    expect(payable(at(3.5), 6, 3)).toBeNull()
    expect(payable(at(0.7), 1.5, 1)).toBeNull()
    expect(payable(at(0.2), 0.5, 0.5)).toBeNull()
  })
})
