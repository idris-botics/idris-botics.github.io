import { describe, expect, it } from 'vitest'
import { TAIL_IN, placeBubble } from './bubbleFollow'

const screen = { w: 1280, h: 720 }
const size = { w: 300, h: 80 }
const robot = (x: number, y: number) => ({ left: x - 35, right: x + 35, top: y - 40, bottom: y + 40 })
/** Where the tail's tip is, across. */
const tip = (s: ReturnType<typeof placeBubble>, w = size.w) => (s.flipX ? s.left + TAIL_IN : s.left + w - TAIL_IN) + s.tailShift

describe('the bubble goes with the robot', () => {
  it('sits above it, tail over its head', () => {
    const s = placeBubble(robot(700, 500), size, screen)
    expect(tip(s)).toBe(700)
    expect(s.below).toBe(false)
    expect(s.top + size.h).toBeLessThan(500 - 40)
  })
  it('mirrors near the left edge, so the tail still points at the robot', () => {
    const s = placeBubble(robot(60, 500), size, screen)
    expect(s.flipX).toBe(true)
    expect(tip(s)).toBe(60)
    expect(s.left).toBeGreaterThanOrEqual(8)
  })
  it('slides the tail when a wide bubble on a phone cannot go as far as the robot', () => {
    const phone = { w: 390, h: 664 }, wide = { w: 312, h: 120 }
    for (let x = 48; x <= 342; x++) expect(tip(placeBubble(robot(x, 500), wide, phone), wide.w), `robot at ${x}`).toBeCloseTo(x, 5)
    // past that the tail stops short of the bubble's corner
    for (const x of [0, 20, 370, 390]) {
      const s = placeBubble(robot(x, 500), wide, phone)
      expect(tip(s, wide.w) - s.left).toBeGreaterThanOrEqual(TAIL_IN)
      expect(s.left + wide.w - tip(s, wide.w)).toBeGreaterThanOrEqual(TAIL_IN)
    }
  })
  it('goes underneath when there is no room above', () => {
    const s = placeBubble(robot(700, 60), size, screen)
    expect(s.below).toBe(true)
    expect(s.top).toBeGreaterThan(60 + 40)
  })
  it('never leaves the screen, wherever the robot is, on a phone too', () => {
    for (const sc of [screen, { w: 360, h: 640 }]) {
      for (let x = -40; x <= sc.w + 40; x += 37) for (let y = -20; y <= sc.h + 20; y += 41) {
        const s = placeBubble(robot(x, y), size, sc)
        expect(s.left).toBeGreaterThanOrEqual(8)
        expect(s.left + size.w).toBeLessThanOrEqual(sc.w - 8 + 0.001)
        expect(s.top).toBeGreaterThanOrEqual(8)
        expect(s.top + size.h).toBeLessThanOrEqual(sc.h - 8 + 0.001)
      }
    }
  })
  it('stays by the robot while it is anywhere on screen: never more than a tail\'s length away up and down', () => {
    for (let x = 40; x <= 1240; x += 50) for (let y = 140; y <= 680; y += 45) {
      const s = placeBubble(robot(x, y), size, screen)
      const gap = s.below ? s.top - (y + 40) : y - 40 - (s.top + size.h)
      expect(gap, `${x},${y}`).toBeLessThanOrEqual(16.001)
      expect(Math.abs(tip(s) - x), `${x},${y}`).toBeLessThanOrEqual(TAIL_IN)
    }
  })
})
