import { describe, expect, it } from 'vitest'
import { KEEP_VISIBLE, chooseDock, dockSizes, judge } from './dock'

const screen = { vw: 1440, vh: 900, top: 64 }
const video = { left: 400, top: 210, width: 640, height: 480 }

describe('where the docked console sits', () => {
  it('is no wider than 420px or 80vw, and no taller than 40vh', () => {
    expect(dockSizes(1440, 900)[0]).toMatchObject({ width: 420, height: 360 })
    expect(dockSizes(400, 900)[0].width).toBe(320)
  })
  it('takes the corner the effect prefers when it fits', () => {
    for (const prefer of ['top-left', 'bottom-left', 'top-right'] as const) {
      const s = chooseDock({ ...screen, prefer, focus: [video], clear: [] })
      expect(s.corner).toBe(prefer)
      expect(s.top).toBeGreaterThanOrEqual(screen.top)
      expect(judge(s, [video], []).hidden).toBeLessThanOrEqual(1 - KEEP_VISIBLE)
    }
  })
  it('moves to another corner when the first would cover the picture or its close button', () => {
    const left = { left: 0, top: 70, width: 700, height: 500 }
    expect(chooseDock({ ...screen, prefer: 'top-left', focus: [left], clear: [] }).corner).toBe('top-right')
    const x = { left: 20, top: 90, width: 48, height: 48 }
    const s = chooseDock({ ...screen, prefer: 'top-left', focus: [video], clear: [x] })
    expect(s.corner).not.toBe('top-left')
    expect(judge(s, [video], [x]).blocks).toBe(0)
  })
  it('never covers the countdown at the bottom left', () => {
    const countdown = { left: 12, top: 840, width: 200, height: 48 }
    const s = chooseDock({ ...screen, prefer: 'bottom-left', focus: [video], clear: [countdown] })
    expect(judge(s, [video], [countdown]).blocks).toBe(0)
  })
  it('stays where it is while that still fits, and shrinks only when it must', () => {
    const first = chooseDock({ ...screen, prefer: 'bottom-right', focus: [video], clear: [] })
    expect(chooseDock({ ...screen, prefer: 'top-left', focus: [video], clear: [], now: first }).corner).toBe('bottom-right')
    const big = { left: 90, top: 100, width: 620, height: 400 }
    const s = chooseDock({ vw: 800, vh: 600, top: 60, prefer: 'top-left', focus: [big], clear: [] })
    expect(judge(s, [big], []).hidden).toBeLessThan(0.3)
  })
  it('leaves at least 85% of a flood that covers the whole page', () => {
    const flood = { left: 0, top: 0, width: 1280, height: 720 }
    const s = chooseDock({ vw: 1280, vh: 720, top: 64, prefer: 'top-left', focus: [flood], clear: [] })
    expect(judge(s, [flood], []).hidden).toBeLessThanOrEqual(0.15)
  })
})
