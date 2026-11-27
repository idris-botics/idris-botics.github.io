import { afterEach, describe, expect, it, vi } from 'vitest'
import usage from '../../content/jokes/usage.json'
import { SECRETS, commandSecrets } from '../secretsRegistry'
import { addGag, isRunning } from '../gags'
import { resolve } from '../sudo/logic'
import { TOKENS } from './config'
import { costOf, effectCost } from './cost'
import { chargeRest } from './stages'

const secrets = commandSecrets()
const read = (line: string) => resolve(line, { secrets, unlocked: () => true })
const cost = (line: string, gag?: Parameters<typeof costOf>[1]) => costOf(read(line), gag).base

describe('what each thing costs', () => {
  it('lets the ways out and the way to a person through for nothing', () => {
    for (const line of ['clear', 'exit', 'hire', 'contact', 'email', 'cv', '!!', '']) expect(cost(line), line).toBe(0)
  })
  it('asks half a point for a built-in or a made-up Linux reply, and a point for a guess', () => {
    for (const line of ['ls', 'whoami', 'history', 'help', 'man sudo', 'pwd', 'cd', 'echo x', 'date', 'uname', 'which x', 'cat notes.txt', 'top', 'curl x', 'kill']) expect(cost(line), line).toBe(0.5)
    expect(cost('banana')).toBe(1)
    expect(costOf(resolve('estop', { secrets, unlocked: () => true })).base).toBe(1)
  })
  it('asks the cheap price for kill and a small one for estop', () => {
    for (const line of ['kill rick', 'kill -9 nothing', 'pkill popup']) expect(cost(line), line).toBe(3)
    expect(cost('sudo estop')).toBe(2)
  })
  it('prices a takeover by the effect that will play, ten to fourteen, in three installments', () => {
    for (const [line, gag] of [['coffee', 'flood'], ['roll', 'rick'], ['omae', 'omae'], ['cat', 'cat'], ['idris', 'summon'], ['moon', 'moon']] as const) {
      const c = costOf(read(line), gag)
      expect(c.base, line).toBeGreaterThanOrEqual(10)
      expect(c.base, line).toBeLessThanOrEqual(14)
      expect(c.stages, line).toBe(3)
    }
    expect(costOf(read('coffee'), 'rick').base, 'Remix dealt it the Rick roll').toBe(TOKENS.EFFECT.rick)
    expect(costOf(read('rm -rf /'))).toEqual({ base: 14, stages: 3 })
    expect(costOf(read('make me a sandwich'))).toEqual({ base: 10, stages: 1 })
  })
  it('falls back to the tier in the registry for an effect with no price of its own', () => {
    expect(effectCost(undefined, { ...secrets[0], tokenTier: 'cheap', stages: 1 })).toEqual({ base: TOKENS.TIER.cheap, stages: 1 })
    expect(effectCost(undefined)).toEqual({ base: TOKENS.TIER.expensive, stages: 1 })
  })
})

describe('the registry says what every console command costs', () => {
  it('has a tier and a number of installments for each, matching the times in the config', () => {
    for (const s of secrets) {
      expect(s.tokenTier, s.id).toBeDefined()
      expect(TOKENS.TIER, s.id).toHaveProperty(s.tokenTier!)
      expect(s.stages, s.id).toBe(s.gag ? (TOKENS.STAGES_AT[s.gag]?.length ?? 0) + 1 : 1)
    }
    const wipe = SECRETS.find((s) => s.ach === 'rootkit')!
    expect(wipe.stages).toBe(TOKENS.STAGES_AT.wipe.length + 1)
  })
  it('keeps the exact lines asked for', () => {
    expect(usage.warn.gentle[0].en).toBe('Usage is getting high. Might be a good time to read something.')
    expect(usage.warn.firm[0].en).toBe('Almost out of tokens. Go look at a project.')
    expect(usage.warn.limit[0].en).toBe('Usage limit reached. Interact with the site to continue using the terminal.')
    expect(usage.refusals.map((l) => l.en)).toEqual(['Usage limit reached. Interact with the site to continue using the terminal.', 'Still no tokens. The site has projects. Try them.', 'The tokens are not that kind of tokens. Go explore.', 'Please stop typing at the empty tank.'])
    expect(usage.closed.en).toBe('Terminal closed to protect you from yourself.')
    expect(usage.abort[0].en).toBe('Out of tokens. I was just getting into it.')
    expect(usage.wipeCancelled.en).toBe('wipe cancelled: usage limit reached')
    expect(usage.interrupted.en).toBe('Process interrupted.')
    expect(usage.kill.nothing.en).toBe('kill: nothing to kill. Yet.')
    expect(usage.kill.usage.en.replaceAll('{c}', 'kill')).toBe('kill: usage: kill <name>')
    expect(usage.kill.done.rick[0].en).toBe('SIGKILL delivered to rick.mp4. It was never gonna give you up. Now it has to.')
    for (const k of ['gentle', 'firm', 'limit'] as const) expect(usage.warn[k].length, k).toBeGreaterThanOrEqual(3)
    expect(usage.refusals.length + 1 + usage.more.length).toBeGreaterThanOrEqual(8)
    expect(TOKENS.REFUSALS_THEN_CLOSE).toBe(8)
  })
  it('never says how usage is earned, beyond using the site and looking at a project', () => {
    const lines = [...usage.warn.gentle, ...usage.warn.firm, ...usage.warn.limit, ...usage.refusals, ...usage.more, ...usage.notEnough, ...usage.abort, usage.closed]
    for (const l of lines) expect(l.en, l.en).not.toMatch(/\b(achievement|tab|gallery|filter|click|scroll|points?|hours?|tomorrow|wait \d|\d+ ?(tokens|%))\b/i)
  })
})

describe('installments', () => {
  const off: (() => void)[] = []
  afterEach(() => { off.splice(0).forEach((f) => f()); vi.useRealTimers() })
  it('takes the rest while the effect is on screen', () => {
    vi.useFakeTimers()
    let paid = 0
    let stopped = ''
    off.push(addGag('cat', (why) => { stopped = why }))
    off.push(chargeRest('cat', 4, (n) => { paid += n; return true }, () => { throw new Error('had enough') }))
    vi.advanceTimersByTime(4999); expect(paid).toBe(0)
    vi.advanceTimersByTime(1); expect(paid).toBe(4)
    vi.advanceTimersByTime(60_000); expect(paid).toBe(8)
    expect(stopped).toBe('')
  })
  it('stops the effect at the first installment that cannot be paid', () => {
    vi.useFakeTimers()
    let left = 4
    const log: string[] = []
    off.push(addGag('rick', (why) => log.push(`abort ${why}`)))
    off.push(chargeRest('rick', 4, (n) => { if (n > left) return false; left -= n; return true }, () => log.push('said')))
    vi.advanceTimersByTime(60_000)
    expect(log).toEqual(['abort tokens', 'said'])
    expect(left).toBe(0)
    expect(isRunning('rick')).toBe(false)
  })
  it('charges nothing more for one that has ended or been closed', () => {
    vi.useFakeTimers()
    let paid = 0
    const gone = addGag('flood', () => {})
    off.push(chargeRest('flood', 4, (n) => { paid += n; return true }, () => {}))
    vi.advanceTimersByTime(1600); expect(paid).toBe(4)
    gone()
    off.push(addGag('flood', () => {})) // another one, not paid through this console
    vi.advanceTimersByTime(60_000)
    expect(paid).toBe(4)
  })
})
