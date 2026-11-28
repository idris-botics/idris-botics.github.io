import { describe, expect, it } from 'vitest'
import { LEGEND_CHANCE, LEGEND_LAST_CHANCE, commentTier, legendChance } from './legend'
import { secretsFor } from './secretsRegistry'

const all = (keyboard: boolean) => secretsFor(keyboard).map((s) => s.ach)

describe('the legendary line', () => {
  it('is one comment in two hundred while anything else is still to be found', () => {
    expect(LEGEND_CHANCE).toBe(1 / 200)
    for (const keyboard of [true, false]) {
      expect(legendChance([], keyboard)).toBe(LEGEND_CHANCE)
      const oneShort = all(keyboard).filter((a) => a !== 'legend' && a !== 'cv')
      expect(legendChance(oneShort, keyboard), 'it and one more are left').toBe(LEGEND_CHANCE)
      expect(legendChance(all(keyboard).filter((a) => a !== 'cv'), keyboard), 'found already, something else left').toBe(LEGEND_CHANCE)
    }
  })
  it('comes one time in five once it is the only one left on this device', () => {
    expect(LEGEND_LAST_CHANCE).toBe(1 / 5)
    for (const keyboard of [true, false]) expect(legendChance(all(keyboard).filter((a) => a !== 'legend'), keyboard)).toBe(LEGEND_LAST_CHANCE)
    // a computer that has only what a phone offers is not at its last one
    expect(legendChance(all(false).filter((a) => a !== 'legend'), true)).toBe(LEGEND_CHANCE)
  })
  it('and goes back to rare when everything has been found, or a new run starts', () => {
    expect(legendChance(all(true), true)).toBe(LEGEND_CHANCE)
    expect(legendChance([], true)).toBe(LEGEND_CHANCE)
  })
  it('leaves the rare comments as often as they were', () => {
    expect(commentTier(0.004, LEGEND_CHANCE)).toBe('legendary')
    expect(commentTier(0.02, LEGEND_CHANCE)).toBe('rare')
    expect(commentTier(0.036, LEGEND_CHANCE)).toBe('normal')
    expect(commentTier(0.19, LEGEND_LAST_CHANCE)).toBe('legendary')
    expect(commentTier(0.22, LEGEND_LAST_CHANCE)).toBe('rare')
    expect(commentTier(0.24, LEGEND_LAST_CHANCE)).toBe('normal')
  })
})
