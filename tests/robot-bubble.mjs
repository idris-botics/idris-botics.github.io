// The pet robot's speech bubble goes where the robot goes: across the screen after coffee, over to the cookie pile, and home again.
// Each sample compares where the bubble's tail points with where the robot is. Usage: node tests/robot-bubble.mjs [url] (SHOTS=dir)
import { chromium, devices } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { enterChaos, sayWord } from './enter-chaos.mjs'

const url = process.argv[2] ?? 'http://localhost:4173/'
const SHOTS = process.env.SHOTS
if (SHOTS) mkdirSync(SHOTS, { recursive: true })
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined })
let bad = 0
const check = (ok, msg) => { console.log(ok ? 'PASS' : 'FAIL', msg); if (!ok) bad++ }
const errors = []

const open = async (opts = {}) => {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 }, ...opts })
  await ctx.addInitScript(() => { try { for (const k of ['rolled', 'cena', 'cookie', 'bugs']) sessionStorage.setItem(k, '1') } catch { /* ignore */ } })
  if (!/localhost/.test(url)) await ctx.route(/hero-reel[^/]*\.(mp4|webm)/, (r) => r.abort())
  const p = await ctx.newPage()
  p.on('pageerror', (e) => errors.push(e.message))
  await p.goto(url, { waitUntil: 'load', timeout: 90000 })
  await enterChaos(p)
  await p.waitForTimeout(3500)
  return { ctx, p }
}
const say = (p, text) => p.evaluate((t) => dispatchEvent(new CustomEvent('portfolio:say', { detail: { text: t, ms: 20000 } })), text)

/** Samples bubble against robot once a frame for `ms`. A bubble's first 300 ms are its entrance. */
const watch = (p, ms) => p.evaluate((len) => new Promise((res) => {
  const out = [], born = new WeakMap(), t0 = performance.now()
  const tick = () => {
    // one frame later than the follower, so what is measured is what was painted
    setTimeout(() => {
      const t = document.querySelector('.toast'), d = document.querySelector('.scout-dock')
      if (t && d) {
        if (!born.has(t)) born.set(t, performance.now())
        if (performance.now() - born.get(t) > 300) {
          const b = t.getBoundingClientRect(), r = d.getBoundingClientRect(), cx = (r.left + r.right) / 2
          const slid = parseFloat(getComputedStyle(t, '::after').translate) || 0
          const tip = (t.classList.contains('tail-left') ? b.left + 40 : b.right - 40) + slid
          const below = t.classList.contains('tail-top')
          out.push({ across: Math.abs(tip - cx), gap: below ? b.top - r.bottom : r.top - b.bottom, on: b.left >= 0 && b.top >= 0 && b.right <= innerWidth && b.bottom <= innerHeight, travelled: innerWidth - cx, flip: t.classList.contains('tail-left'), below })
        }
      }
      if (performance.now() - t0 < len) requestAnimationFrame(tick); else res(out)
    }, 0)
  }
  requestAnimationFrame(tick)
}), ms)

const judge = (name, s, { far }) => {
  const q = (f, k = 0.97) => { const v = s.map(f).sort((a, c) => a - c); return v[Math.floor((v.length - 1) * k)] }
  const reach = s.length ? Math.max(...s.map((x) => x.travelled)) : 0
  check(s.length > 40 && reach > far, `${name}: the robot really went somewhere, with a bubble up (${s.length} samples, ${Math.round(reach)} px from the right edge)`)
  if (!s.length) return
  check(q((x) => x.across) <= 60, `${name}: the tail stays over the robot (97% within ${Math.round(q((x) => x.across))} px)`)
  check(q((x) => x.gap) <= 40 && q((x) => -x.gap) <= 24, `${name}: and right against it (gap ${Math.round(q((x) => x.gap, 0.03))} to ${Math.round(q((x) => x.gap))} px)`)
  check(s.every((x) => x.on), `${name}: never off the screen`)
}

{
  const { ctx, p } = await open()
  const home = await watch(p, 100)
  await say(p, 'Standing still, at home.')
  await p.waitForTimeout(900)
  const atHome = await p.evaluate(() => { const t = document.querySelector('.toast'); return { translate: t.style.translate, cls: t.className } })
  check(atHome.translate === '' && atHome.cls === 'toast', `at home the bubble sits where the stylesheet puts it (${JSON.stringify(atHome)})`)
  void home
  await p.locator('.toast-x').click()
  await sayWord(p, 'coffee')
  await p.waitForFunction(() => !!document.querySelector('.scout-dock.wired'), null, { timeout: 15000 })
  await p.waitForTimeout(3500)
  await say(p, 'I am moving rather fast and I would like you to know that this is still me talking.')
  const s = await watch(p, 9000)
  judge('coffee', s, { far: 300 })
  check(s.some((x) => x.flip) || s.every((x) => x.travelled < 1000), 'near the left edge the tail swaps sides')
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/bubble-coffee.png` })
  await ctx.close()
}
{
  const { ctx, p } = await open()
  await sayWord(p, 'cookie')
  await p.locator('.cookie .btn').click()
  await p.waitForFunction(() => !!document.querySelector('.scout-dock.eating'), null, { timeout: 10000 })
  await say(p, 'Mmm. Do not mind me.')
  await p.waitForTimeout(1600)
  const s = await watch(p, 3500)
  judge('eating cookies', s, { far: 250 })
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/bubble-eating.png` })
  // and back home again
  await p.waitForFunction(() => !document.querySelector('.scout-dock.eating'), null, { timeout: 20000 })
  await p.waitForTimeout(1800)
  await say(p, 'Home again.')
  await p.waitForTimeout(900)
  const back = await p.evaluate(() => { const t = [...document.querySelectorAll('.toast')].at(-1); return t ? t.style.translate : 'none' })
  check(back === '', `back home, the bubble is back in its usual place (${back || 'no offset'})`)
  await ctx.close()
}
{
  const { browserName, defaultBrowserType, ...device } = devices['iPhone 13']
  const { ctx, p } = await open(device)
  await sayWord(p, 'coffee')
  await p.waitForFunction(() => !!document.querySelector('.scout-dock.wired'), null, { timeout: 15000 })
  await p.waitForTimeout(3500)
  await say(p, 'Still me.')
  judge('coffee on a phone', await watch(p, 7000), { far: 120 })
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/bubble-phone.png` })
  await ctx.close()
}

check(errors.length === 0, `no page errors ${errors.slice(0, 3).join(' | ')}`)
await b.close()
process.exit(bad ? 1 : 0)
