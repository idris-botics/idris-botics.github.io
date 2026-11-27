import { afterEach, describe, expect, it, vi } from 'vitest'
import { GAGS, abortGag, addGag, dockFor, expectGag, gagForWord, isRunning, onGagStart, onGagsChange, runningGags, setDealer } from './gags'
import { escapeNow, escapesHeld, holdEscapes } from './escapeClock'

describe('the gags on screen', () => {
  const off: (() => void)[] = []
  afterEach(() => { off.splice(0).forEach((f) => f()) })
  it('knows what runs, tells who asked, and stops one through its own abort', () => {
    const starts: [string, boolean][] = []
    let changes = 0
    off.push(onGagStart((n, byConsole) => starts.push([n, byConsole])), onGagsChange(() => changes++))
    const aborted: string[] = []
    expectGag('rick', 1000)
    off.push(addGag('rick', (why) => aborted.push(`rick ${why}`), 1500))
    off.push(addGag('cena', () => aborted.push('cena'), 1500))
    expect(starts).toEqual([['rick', true], ['cena', false]])
    expect(runningGags().sort()).toEqual(['cena', 'rick'])
    expect(abortGag('rick', 'tokens')).toBe(true)
    expect(aborted).toEqual(['rick tokens'])
    expect(isRunning('rick')).toBe(false)
    expect(abortGag('rick', 'kill')).toBe(false)
    expect(changes).toBe(3)
  })
  it('an expectation does not last', () => {
    const starts: boolean[] = []
    off.push(onGagStart((_n, byConsole) => starts.push(byConsole)))
    expectGag('cat', 0)
    off.push(addGag('cat', () => {}, 60_000))
    expect(starts).toEqual([false])
  })
  it('the Remix flush is never cut off', () => {
    off.push(addGag('remix', () => { throw new Error('no') }))
    expect(abortGag('remix', 'kill')).toBe(false)
    expect(isRunning('remix')).toBe(true)
  })
  it('every gag says what must stay visible and where the console would rather sit', () => {
    for (const [n, g] of Object.entries(GAGS)) { expect(g.focus.length, n).toBeGreaterThan(0); expect(dockFor(n as keyof typeof GAGS), n).toMatch(/^(top|bottom)-(left|right)$/) }
    expect(dockFor('rick')).toBe('top-left')
    expect(dockFor('moon')).toBe('bottom-left')
  })
  it('knows which effect a word plays, also when Remix has dealt it another', () => {
    expect(gagForWord('coffee')).toBe('flood')
    const undo = setDealer((w) => (w === 'coffee' ? 'roll' : w))
    expect(gagForWord('coffee')).toBe('rick')
    undo()
    expect(gagForWord('coffee')).toBe('flood')
  })
})

describe('the escape clock', () => {
  it('does not count the time it is held, and carries on from the same value', () => {
    const a = escapeNow(1000)
    holdEscapes(true, 1000)
    expect(escapesHeld()).toBe(true)
    expect(escapeNow(9000)).toBe(a)
    holdEscapes(true, 5000) // asking twice changes nothing
    holdEscapes(false, 9000)
    expect(escapeNow(9000)).toBe(a)
    expect(escapeNow(9500)).toBe(a + 500)
    vi.restoreAllMocks()
  })
})
