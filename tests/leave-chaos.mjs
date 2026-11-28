// Leaving Chaos in the middle of everything leaves nothing behind: no overlay, no sound, no locked scroll, no piece of the page out of
// place, and nothing comes back on the next visit by itself. Usage: node tests/leave-chaos.mjs [url]  (a test build: it has the hooks
// that start the random takeovers)
import { chromium } from '@playwright/test'
import { enterChaos, sayWord } from './enter-chaos.mjs'

const url = process.argv[2] ?? 'http://localhost:4173/'
const base = url + (url.includes('?') ? '&' : '?') + 'e2e=1'
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--autoplay-policy=no-user-gesture-required'] })
let bad = 0
const check = (ok, msg) => { console.log(ok ? 'PASS' : 'FAIL', msg); if (!ok) bad++ }
const errors = []
const wait = (p, ms) => p.waitForTimeout(ms)
const force = (p, k) => p.evaluate((x) => dispatchEvent(new CustomEvent('portfolio:repeat-event', { detail: x })), k)
const effects = [
  ['the Rick roll', (p) => force(p, 'rick'), '.rick-video'],
  ['John Cena', (p) => force(p, 'cena'), '.cena-video'],
  ['the cat video', (p) => sayWord(p, 'cat'), '.clip-video'],
  ['the omae clip', (p) => sayWord(p, 'omae'), '.clip-video, .omae'],
  ['the coffee flood', (p) => sayWord(p, 'coffee'), '.coffee-flood'],
  ['the portrait', (p) => sayWord(p, 'idris'), '.summon'],
  ['the barrel roll', (p) => sayWord(p, 'roll'), 'html.rolling'],
  ['the cookie', (p) => sayWord(p, 'cookie'), '.cookie'],
  ['the fallen page', (p) => p.locator('.moon').click(), '.pile-note'],
  ['the page being put back', async (p) => { await p.locator('.moon').click(); await p.locator('.pile-note').waitFor({ timeout: 9000 }); await p.locator('.pile-note button').first().click() }, '.wait-note'],
]
/** What is left of Chaos on the calm page. */
const left = (p) => p.evaluate(() => {
  const out = []
  for (const s of ['.rick', '.cena', '.clip', '.omae', '.summon', '.coffee-flood', '.coffee-brew', '.coffee-can', '.coffee-mug', '.cookie', '.cookie-pile', '.cookie-storm', '.gulp', '.wipe', '.pile-note', '.wait-note', '.blank-site', '.remix-flush', '.nani-storm', '.boom', '.crash', '.vid-count']) if (document.querySelector(s)) out.push(s)
  for (const v of document.querySelectorAll('video, audio')) if (!v.paused && !v.muted) out.push('sound still playing')
  for (const c of ['shake', 'rolling', 'coffee-steam', 'vibrate', 'all-visible', 'sudo-open', 'wish-open', 'gold-toast']) if (document.documentElement.classList.contains(c)) out.push(`html.${c}`)
  if (getComputedStyle(document.body).overflow === 'hidden') out.push('scroll locked')
  // anything still on its way somewhere, or left tilted and displaced
  const moving = [...document.querySelectorAll('main *')].filter((e) => /translate\(.*rotate\(/.test(e.style.transform) || (e.style.transition.includes('transform') && e.getAnimations().length > 0)).length
  if (moving) out.push(`${moving} pieces still moving or out of place`)
  return out
})

for (const [name, start, sel] of effects) {
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } })
  await ctx.addInitScript(() => { try { for (const k of ['rolled', 'cena', 'cookie', 'bugs']) sessionStorage.setItem(k, '1') } catch { /* ignore */ } })
  const p = await ctx.newPage()
  p.on('pageerror', (e) => errors.push(`${name}: ${e.message.slice(0, 160)}`))
  try {
    await p.goto(base, { waitUntil: 'load', timeout: 90000 })
    await enterChaos(p)
    await wait(p, 1500)
    const from = await p.evaluate(() => scrollY)
    await start(p)
    await p.locator(sel).first().waitFor({ state: 'attached', timeout: 12000 })
    await wait(p, /barrel|flood/.test(name) ? 150 : 900)
    // by whatever means: some effects lie over the header button, and the point here is what leaving leaves behind
    await p.evaluate(() => document.querySelector('.site-header .chaos-btn')?.click())
    await wait(p, 2600)
    const after = await left(p)
    const at = await p.evaluate(() => scrollY)
    check((await p.evaluate(() => document.documentElement.dataset.mode)) === 'calm' && after.length === 0, `leaving during ${name}: nothing is left behind (${after.join(', ')})`)
    if (/put back/.test(name)) check(Math.abs(at - from) < 60, `and the page is where it was left (${from} -> ${at})`)
    await enterChaos(p)
    await wait(p, 6000)
    const returned = (await left(p)).filter((x) => !/pieces still/.test(x))
    check(returned.length === 0, `going back in, ${name} does not come back by itself (${returned.join(', ')})`)
  } catch (e) { check(false, `${name} threw: ${e.message.split('\n')[0]}`) }
  await ctx.close()
}
check(errors.length === 0, `no page errors (${errors.slice(0, 3).join(' | ')})`)
await b.close()
console.log(bad ? `${bad} FAILED` : 'ALL PASSED')
process.exit(bad ? 1 : 0)
