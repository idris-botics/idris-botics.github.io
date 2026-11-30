// What a visitor gets while sudo is hidden (src/lab.ts), and what the owner gets with the private link. Run it against a production build
// or the published site (not `build:e2e`, where everything is on): node tests/sudo-hidden.mjs [url]
// The owner's checks need the key: LAB_KEY=..., or the private ../MY-TEST-LINK.txt beside the repository. Without it they are skipped.
import { chromium, devices } from '@playwright/test'
import { existsSync, readFileSync } from 'node:fs'
import { mkdirSync } from 'node:fs'
import { enterChaos, sayWord } from './enter-chaos.mjs'

const url = process.argv[2] ?? 'http://localhost:4173/'
const live = !/localhost/.test(url)
const LINK_FILE = new URL('../../MY-TEST-LINK.txt', import.meta.url)
const KEY = process.env.LAB_KEY ?? (existsSync(LINK_FILE) ? /#lab=(?!off)([a-z0-9-]{10,})/.exec(readFileSync(LINK_FILE, 'utf8'))?.[1] : undefined)
const SHOTS = process.env.SHOTS
if (SHOTS) mkdirSync(SHOTS, { recursive: true })
const ONLY = process.env.ONLY?.split(',')
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined })
let bad = 0, good = 0
const check = (ok, msg) => { console.log(ok ? 'PASS' : 'FAIL', msg); if (ok) good++; else bad++ }
const errors = []

async function open({ seed = null, device = {}, hash = '' } = {}) {
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, ...device })
  await ctx.addInitScript((seed) => {
    try {
      for (const k of ['rolled', 'cena', 'cookie', 'bugs']) sessionStorage.setItem(k, '1')
      if (!seed || sessionStorage.getItem('seeded')) return
      sessionStorage.setItem('seeded', '1')
      for (const [k, v] of Object.entries(seed)) localStorage.setItem(k, v)
    } catch { /* ignore */ }
  }, seed)
  if (live) await ctx.route(/hero-reel[^/]*\.(mp4|webm)/, (r) => r.abort())
  const p = await ctx.newPage()
  p.on('pageerror', (e) => errors.push(e.message))
  const sent = []
  p.on('request', (r) => sent.push(decodeURIComponent(r.url()) + ' ' + (r.postData() ?? '')))
  await p.goto(url + hash, { waitUntil: 'load', timeout: 90000 })
  return { ctx, p, sent }
}
const wait = (p, ms) => p.waitForTimeout(ms)
const count = (p, sel) => p.locator(sel).count()
const seen = async (p, sel, ms = 8000) => { try { await p.locator(sel).first().waitFor({ state: 'attached', timeout: ms }); return true } catch { return false } }
const gone = async (p, sel, ms = 8000) => { try { await p.waitForFunction((s) => !document.querySelector(s), sel, { timeout: ms }); return true } catch { return false } }
const type = (p, s) => p.keyboard.type(s, { delay: 30 })
const found = (p) => p.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('chaos-progress') ?? '{"found":{}}').found))
const counter = async (p) => (await p.locator('.ach > .btn').first().innerText({ timeout: 2000 }).catch(() => '')).replace(/\s+/g, ' ')
/** Everything a visitor can see or hear read out. */
const words = (p) => p.evaluate(() => `${document.body.innerText} ${[...document.querySelectorAll('[aria-label], [title], [role=status]')].map((e) => `${e.getAttribute('aria-label') ?? ''} ${e.getAttribute('title') ?? ''} ${e.textContent}`).join(' ')}`)
const progress = (ids) => ({ 'chaos-progress': JSON.stringify({ epoch: 3, schema: 1, updated: 5, found: Object.fromEntries(ids.map((a, i) => [a, { found: true, at: i + 1, help: 0 }])) }) })
const focusPage = (p) => p.evaluate(() => document.activeElement?.blur?.())
const section = async (name, fn) => {
  if (ONLY && !ONLY.includes(name)) return
  console.log(`--- ${name}`)
  try { await fn() } catch (e) { check(false, `${name} threw: ${e.message.split('\n')[0]}`) }
}

await section('warning-screens', async () => {
  const { ctx, p, sent } = await open()
  const never = []
  const look = async (where) => { if (/sudo/i.test(await words(p))) never.push(where) }
  await look('Calm')
  await type(p, 'sudo'); await wait(p, 600)
  await p.getByRole('button', { name: 'Enter Chaos' }).click(); await wait(p, 500); await look('notice')
  await type(p, 'sudo'); await wait(p, 700)
  check((await count(p, '.sudo-win')) === 0, 'typing sudo on the first warning screen opens nothing')
  await p.getByRole('button', { name: 'Proceed', exact: true }).click(); await seen(p, '.crawl'); await wait(p, 1500); await look('crawl')
  await type(p, 'sudo estop'); await wait(p, 700)
  await p.evaluate(() => dispatchEvent(new CustomEvent('portfolio:estop')))
  await wait(p, 500)
  check((await count(p, '.sudo-win')) === 0 && (await count(p, '.gate .crawl')) === 1, 'sudo estop does nothing, typed or sent from the browser tools')
  await p.evaluate(() => document.querySelector('.crawl-inner').dispatchEvent(new Event('animationend', { bubbles: true })))
  await p.getByRole('button', { name: 'OK', exact: true }).click()
  for (let i = 0; i < 12 && (await count(p, '.gate')); i++) {
    await look('questions')
    const q = await p.locator('.gate-card h2').innerText().catch(() => '')
    await p.locator(/final question/i.test(q) ? '.gate .gate-actions button:not(.chaos-btn)' : '.gate .gate-actions .chaos-btn').last().click().catch(() => {})
    await wait(p, 100)
  }
  await wait(p, 8000)
  check((await count(p, '.sudo-reveal, .sudo-win')) === 0, 'no window arrives after getting in')
  check(!(await found(p)).includes('survived-crawl'), 'finishing the crawl earns nothing')
  await look('Chaos')
  await p.getByRole('button', { name: 'Restore order' }).click(); await wait(p, 1200)
  await p.getByRole('button', { name: 'Enter Chaos' }).click(); await p.getByRole('button', { name: 'Proceed', exact: true }).click(); await seen(p, '.crawl'); await wait(p, 2500)
  check((await count(p, '.crawl-sudo')) === 0, 'the next crawl carries no hint')
  await look('second crawl')
  check(never.length === 0, `the word sudo is nowhere to be seen (${never.join(', ') || 'nowhere'})`)
  check(!sent.some((s) => /\/Sudo-[\w-]+\.(js|css)/.test(s)), 'the console\'s code is never fetched')
  await ctx.close()
})

await section('as-before', async () => {
  const { ctx, p } = await open()
  await enterChaos(p); await wait(p, 3500)
  await focusPage(p)
  await type(p, 'sudo'); await wait(p, 600)
  check((await count(p, '.sudo-win')) === 0, 'typing sudo in Chaos opens nothing')
  await type(p, 'coffee')
  check(await seen(p, '.coffee-brew, .coffee-flood', 6000), 'a hidden word typed on the page works, as before')
  await wait(p, 1500)
  check((await found(p)).includes('coffee'), 'and is earned')
  check(/\/23\b/.test(await counter(p)), `the counter is out of 23 (${await counter(p)})`)
  await gone(p, '.coffee-flood', 20000)
  await p.evaluate(() => { dispatchEvent(new CustomEvent('portfolio:sudo-run', { detail: { id: 'roll', command: 'roll' } })); dispatchEvent(new CustomEvent('portfolio:wipe')) })
  await wait(p, 1500)
  check((await count(p, '.wipe, .rick, html.rolling')) === 0, 'the console\'s own requests are not heard')
  await type(p, 'votest'); await type(p, 'labreset'); await wait(p, 1500)
  check((await count(p, '.wish')) === 0 && (await found(p)).includes('coffee'), 'votest and labreset do nothing for a visitor')
  check((await count(p, '.lab-tag')) === 0, 'no test-mode label')
  await ctx.close()
})

await section('nothing-leaks', async () => {
  // a browser that earned sudo achievements before they were hidden: they are kept, and not shown
  const { ctx, p } = await open({ seed: progress(['moon', 'survived-crawl', 'root', 'snack']) })
  await enterChaos(p); await wait(p, 3000)
  check(/(^| )1\/23\b/.test(await counter(p)), `sudo achievements earned earlier are not counted (${await counter(p)})`)
  await p.locator('.ach > .btn').first().click(); await wait(p, 400)
  const list = await p.locator('.ach').innerText()
  check(!/sudo|crawl|root|snack/i.test(list), 'nor listed')
  await p.locator('.ach > .btn').first().click()
  check((await found(p)).includes('root'), 'and stay saved for later')
  // walk the hint robot as far as it goes, a few times
  let said = ''
  for (let round = 0; round < 4; round++) {
    await p.locator('.hb-btn').click(); await wait(p, 400)
    for (let i = 0; i < 9; i++) {
      said += ' ' + (await p.locator('.hb-panel').innerText().catch(() => ''))
      const next = p.locator('.hb-opts .btn').first()
      if (!(await next.count()) || (await count(p, '.hb-hint'))) break
      await next.click().catch(() => {}); await wait(p, 250)
    }
    said += ' ' + (await p.locator('.hb-panel').innerText().catch(() => ''))
    await p.locator('.hb-x').click().catch(() => {}); await wait(p, 300)
  }
  check(said.length > 100 && !/sudo/i.test(said), 'the hint robot never mentions it')
  await ctx.close()
})

await section('narrow-computer', async () => {
  const { ctx, p } = await open({ device: { viewport: { width: 390, height: 700 } } })
  await enterChaos(p); await wait(p, 2500)
  await p.locator('.corner-fab').click(); await wait(p, 400)
  check(await p.locator('.cmdbox').isVisible(), 'a narrow computer window still has the word box')
  await ctx.close()
})

await section('remix-as-before', async () => {
  const { ctx, p } = await open({ seed: { 'chaos-epoch': '3', 'chaos-remix': '1' } })
  await enterChaos(p); await wait(p, 3000); await focusPage(p)
  await type(p, 'cat'); await wait(p, 1800)
  const cat = await p.evaluate(() => { const v = document.querySelector('.clip video'); return !!v && /cat-poster/.test(v.getAttribute('poster') ?? '') })
  check(!cat && /remix/i.test(await p.locator('.toast').first().innerText().catch(() => '')), 'Remix still deals a typed word a different gag')
  await ctx.close()
})

await section('phone', async () => {
  const { browserName, defaultBrowserType, ...device } = devices['iPhone 13']
  const { ctx, p } = await open({ device })
  await enterChaos(p); await wait(p, 3000)
  await p.locator('.corner-fab').tap(); await wait(p, 400)
  await p.locator('.cmd-chips .chip', { hasText: 'coffee' }).tap()
  check(await seen(p, '.coffee-brew, .coffee-flood', 6000), 'phone: the word box works')
  check(!/sudo/i.test(await words(p)), 'phone: nothing about sudo')
  await ctx.close()
})

await section('wrong-key', async () => {
  const { ctx, p } = await open({ hash: '#lab=aaaaa-aaaaa-aaaaa-aaaaa' })
  await wait(p, 1500)
  check((await count(p, '.lab-tag')) === 0 && (await p.evaluate(() => localStorage.getItem('site-lab'))) === null && !(await p.evaluate(() => location.hash)).includes('lab'), 'a wrong key opens nothing, and leaves the address')
  // the stored value copied from the public code does not work either: it is the fingerprint, not the key
  await p.evaluate(() => localStorage.setItem('site-lab', 'da79eca480a96292be75d29ccd2352f0c3f68342bb489c75a73030519bff8b82'))
  await p.reload({ waitUntil: 'load' }); await wait(p, 1500)
  check((await count(p, '.lab-tag')) === 0, 'nor does the fingerprint that is in the public code')
  await ctx.close()
})

if (!KEY) console.log('(no key: the owner\'s checks are skipped)')
else await section('owner', async () => {
  const { ctx, p, sent } = await open({ hash: `#lab=${KEY}` })
  check(await seen(p, '.lab-tag', 15000), 'the private link turns test mode on, and the page says so')
  check(!(await p.evaluate(() => location.href)).includes('lab='), 'the key is taken out of the address at once')
  await wait(p, 3000)
  check(!sent.some((s) => s.includes(KEY)), `the key is never sent anywhere (${sent.length} requests)`)
  await p.reload({ waitUntil: 'load' })
  check(await seen(p, '.lab-tag', 15000), 'it is remembered on this device')
  await enterChaos(p); await wait(p, 3500); await focusPage(p)
  await type(p, 'coffee'); await wait(p, 1500)
  check((await count(p, '.coffee-brew, .coffee-flood')) === 0, 'test mode: a typed word needs the console now')
  await p.locator('.sudo-live').waitFor({ state: 'attached', timeout: 30000 })
  await type(p, 'sudo')
  check(await seen(p, '.sudo-win', 6000), 'test mode: typing sudo opens the console')
  await p.locator('#sudo-input').fill('coffee'); await p.keyboard.press('Enter')
  check(await seen(p, '.coffee-flood.root', 12000), 'test mode: the console runs the strong version')
  check(/\/29\b/.test(await counter(p)), `test mode: out of 29 (${await counter(p)})`)
  await gone(p, '.coffee-flood', 25000); await wait(p, 1000); await focusPage(p)
  await type(p, 'votest')
  check(await seen(p, '.wish-card', 8000) && /TEST00/.test(await p.locator('.wish-code').innerText()), 'test mode: votest shows the sample voucher')
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/votest.png` })
  await p.keyboard.press('Escape'); await gone(p, '.wish'); await wait(p, 800)
  await type(p, 'labreset')
  await wait(p, 5000)
  check((await found(p)).length === 0 && (await p.evaluate(() => localStorage.getItem('chaos-sudo'))) === null, 'test mode: labreset wipes this device')
  check(await seen(p, '.lab-tag', 15000), 'and test mode stays on')
  await p.goto(url + '#lab=off', { waitUntil: 'load' }); await wait(p, 2500)
  check((await count(p, '.lab-tag')) === 0 && (await p.evaluate(() => localStorage.getItem('site-lab'))) === null, '#lab=off leaves test mode')
  check(!sent.some((s) => s.includes(KEY)), 'and still the key was never sent')
  await ctx.close()
})

check(errors.length === 0, `no page errors ${errors.slice(0, 3).join(' | ')}`)
await b.close()
console.log(bad ? `${bad} FAILED, ${good} passed` : `all ${good} passed`)
process.exit(bad ? 1 : 0)
