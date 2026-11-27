import { describe, expect, it } from 'vitest'
import { isKey, labOn, ownerTools, sudoOn } from './lab'

describe('the gateway', () => {
  it('refuses a wrong key, an empty one and the word itself', async () => {
    for (const k of ['', 'lab', 'off', 'sudo', 'aaaaa-aaaaa-aaaaa-aaaaa']) expect(await isKey(k), k).toBe(false)
  })
  it('in the test builds everything is on, without calling it test mode', () => {
    expect(sudoOn()).toBe(true)
    expect(ownerTools()).toBe(true)
    expect(labOn()).toBe(false)
  })
})
