import { afterEach, describe, expect, it, vi } from 'vitest'
import { escapeNow, escapesHeld, holdEscapes } from './escapeClock'
import { isAway, presentTimeout, setAway } from './presence'

afterEach(() => { setAway(false); holdEscapes(false); vi.useRealTimers() })

describe('away from the window', () => {
  it('stops the escape clock, and the console can hold it at the same time without either letting go for the other', () => {
    setAway(true)
    expect(isAway()).toBe(true)
    expect(escapesHeld()).toBe(true)
    holdEscapes(true)
    setAway(false)
    expect(escapesHeld(), 'the console still holds it').toBe(true)
    setAway(true)
    holdEscapes(false)
    expect(escapesHeld(), 'still away').toBe(true)
    setAway(false)
    expect(escapesHeld()).toBe(false)
    const a = escapeNow()
    expect(Number.isFinite(a)).toBe(true)
  })
  it('a timeout counts only the time spent here', () => {
    vi.useFakeTimers()
    let ran = 0
    presentTimeout(() => ran++, 1000)
    vi.advanceTimersByTime(600)
    setAway(true)
    vi.advanceTimersByTime(60_000)
    expect(ran).toBe(0)
    setAway(false)
    vi.advanceTimersByTime(399)
    expect(ran).toBe(0)
    vi.advanceTimersByTime(1)
    expect(ran).toBe(1)
  })
  it('a cancelled one never runs, away or not', () => {
    vi.useFakeTimers()
    let ran = 0
    const cancel = presentTimeout(() => ran++, 100)
    setAway(true); cancel(); setAway(false)
    vi.advanceTimersByTime(1000)
    expect(ran).toBe(0)
  })
})
