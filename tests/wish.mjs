// The wish voucher, end to end, using only what a visitor has: progress saved in the browser, then the last secret earned for real. It needs
// no test shortcuts, so it runs against the published site too.
// Usage: node --experimental-strip-types tests/wish.mjs [url]   (SHOTS=dir for screenshots, ONLY=a,b for some sections)
// A local url may serve either build; the published site must never carry a test shortcut.
import { chromium, devices } from '@playwright/test'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { enterChaos, sayWord } from './enter-chaos.mjs'
import { SECRETS, secretsFor } from '../src/chaos/secretsRegistry.ts'

const base = process.argv[2] ?? 'http://localhost:4173/'
const live = !/localhost/.test(base)
const SHOTS = process.env.SHOTS
if (SHOTS) mkdirSync(SHOTS, { recursive: true })
const ONLY = process.env.ONLY?.split(',')
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--autoplay-policy=no-user-gesture-required'] })
let bad = 0, good = 0
const check = (ok, msg) => { console.log(ok ? 'PASS' : 'FAIL', msg); if (ok) good++; else bad++ }
const errors = []

const TEXT = 'All achievements found. Idris now owes you one small wish. The robot witnessed it.'
const FINE = 'Reasonable, legal and Idris-sized. No wishing for more wishes. Idris may say no. Valid for 6 months.'
const TEASE = '??? a prize for the thorough.'
// While sudo is hidden (src/lab.ts) a computer offers what a phone does. The site under test says which it is by its own counter.
const SUDO = await (async () => {
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } })
  await ctx.addInitScript(() => { for (const k of ['rolled', 'cena', 'cookie', 'bugs']) sessionStorage.setItem(k, '1'); localStorage.setItem('chaos-progress', JSON.stringify({ epoch: 3, schema: 1, updated: 1, found: { moon: { found: true, at: 1, help: 0 } } })) })
  if (live) await ctx.route(/hero-reel[^/]*\.(mp4|webm)/, (r) => r.abort())
  const p = await ctx.newPage()
  await p.goto(base, { waitUntil: 'load', timeout: 90000 })
  await enterChaos(p)
  await p.locator('.ach > .btn').first().waitFor({ timeout: 30000 })
  const text = await p.locator('.ach > .btn').first().innerText()
  await ctx.close()
  return /\/\s*29\b/.test(text)
})()
console.log(SUDO ? '(this site has the sudo console on)' : '(sudo is hidden on this site: computers count what phones count)')
const ids = (keyboard) => secretsFor(keyboard && SUDO).map((s) => s.ach)
const needs = (keyboard) => ids(keyboard).filter((a) => a !== 'legend')
const without = (list, ...drop) => list.filter((a) => !drop.includes(a))
const OLD_VOUCHER = { code: 'WISH-20260101-ABC123', issued: '2026-01-01', expires: '2026-07-01', clean: true, legend: false, seen: true }

/** A browser that already has this progress (and maybe a voucher). Seeded once: a reload keeps what the site has saved since. */
async function open({ found = [], help = {}, voucher = null, lang = 'en', device = {}, query = '' } = {}) {
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'], ...device })
  await ctx.addInitScript(({ found, help, voucher, lang }) => {
    try {
      for (const k of ['rolled', 'cena', 'cookie', 'bugs']) sessionStorage.setItem(k, '1') // the random interruptions have their own tests
      if (sessionStorage.getItem('seeded')) return
      sessionStorage.setItem('seeded', '1')
      const t = Date.now() - 100000
      localStorage.setItem('chaos-progress', JSON.stringify({ epoch: 3, schema: 1, updated: t, found: Object.fromEntries(found.map((a, i) => [a, { found: true, at: t + i, help: help[a] ?? 0 }])) }))
      if (voucher) localStorage.setItem('chaos-wish', JSON.stringify(voucher))
      localStorage.setItem('lang', lang)
    } catch { /* ignore */ }
  }, { found, help, voucher, lang })
  // over a real network the hero video is still downloading long after the page is ready
  if (live) await ctx.route(/hero-reel[^/]*\.(mp4|webm)/, (r) => r.abort())
  const p = await ctx.newPage()
  p.on('pageerror', (e) => errors.push(e.message))
  const sent = []
  p.on('request', (r) => sent.push(decodeURIComponent(r.url().replace(/\+/g, ' ')) + ' ' + (r.postData() ?? '')))
  await p.goto(base + query, { waitUntil: 'load', timeout: 90000 })
  return { ctx, p, sent }
}
const wait = (p, ms) => p.waitForTimeout(ms)
const seen = async (p, sel, ms = 8000) => { try { await p.locator(sel).first().waitFor({ state: 'attached', timeout: ms }); return true } catch { return false } }
const gone = async (p, sel, ms = 8000) => { try { await p.waitForFunction((s) => !document.querySelector(s), sel, { timeout: ms }); return true } catch { return false } }
const type = (p, s) => p.keyboard.type(s, { delay: 30 })
const count = (p, sel) => p.locator(sel).count()
const stored = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('chaos-wish') ?? 'null'))
const found = (p) => p.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('chaos-progress') ?? '{"found":{}}').found))
const counter = (p) => p.locator('.ach .btn').first().innerText().catch(() => '')
const mode = (p) => p.evaluate(() => document.documentElement.dataset.mode)
const shot = async (p, name) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/${name}.png` }) }
const cardText = (p) => p.locator('.wish-card').innerText()
/** The four core secrets are in the saved progress, so the contact card of the ending opens on every Chaos visit: close it. */
const closeEndCard = async (p) => { if (await seen(p, '.end-card', 5000)) await p.locator('.end-card > button').click() }
const chaos = async (opts, { endCard = true } = {}) => {
  const x = await open(opts)
  await enterChaos(x.p)
  await seen(x.p, '.chaos-layer', 30000)
  await wait(x.p, 600)
  if (endCard) await closeEndCard(x.p)
  await wait(x.p, 1800) // the intro, and the name breaking by itself
  return x
}
const focusPage = (p) => p.evaluate(() => document.activeElement?.blur?.())
const summonThenClose = async (p) => {
  await focusPage(p); await sayWord(p, 'idris')
  const up = await seen(p, '.summon', 6000)
  await wait(p, 1500)
  const early = await count(p, '.wish-card')
  await p.locator('.summon').click({ position: { x: 20, y: 20 } }).catch(() => {})
  await gone(p, '.summon', 20000)
  return { up, early }
}
const closeVoucher = async (p) => { await p.keyboard.press('Escape'); return gone(p, '.wish', 4000) }
const openList = async (p) => { await p.locator('.ach > .btn').first().click(); await wait(p, 300) }
const NEEDS_SUDO = ['console-last', 'wipe-last', 'computer-with-phone-set']
const section = async (name, fn) => {
  if (ONLY && !ONLY.includes(name)) return
  if (!SUDO && NEEDS_SUDO.includes(name)) { console.log(`--- ${name} (skipped: needs sudo)`); return }
  console.log(`--- ${name}`)
  try { await fn() } catch (e) { check(false, `${name} threw: ${e.message.split('\n')[0]}`) }
}

await section('shortcut', async () => {
  const { ctx, p } = await chaos({ found: ['moon'], query: '?e2e=1' }, { endCard: false })
  const hook = await p.evaluate(() => typeof window.__award)
  // only a local server may be a test build (`npm run build:e2e`): anything else must be clean
  if (!live && hook === 'function') check(true, 'local test build: ?e2e=1 still gives tests their shortcut (`npm run build` itself refuses to ship it)')
  else {
    check(hook === 'undefined', '?e2e=1 gives nothing: there is no window.__award')
    await p.evaluate(() => { for (const detail of ['cat', 'legend', 'rootkit']) dispatchEvent(new CustomEvent('portfolio:award', { detail })) })
    await p.evaluate(() => dispatchEvent(new CustomEvent('portfolio:repeat-event', { detail: 'rick' })))
    await wait(p, 2600)
    const saved = (await found(p)).filter((a) => a !== 'survived-crawl') // earned for real by walking through the crawl just now
    check(saved.join() === 'moon', `no window event awards anything (saved: ${saved.join()})`)
    check((await count(p, '.rick, .cena')) === 0, 'the test-only jumpscare trigger is gone too')
    const scripts = await p.evaluate(() => performance.getEntriesByType('resource').map((r) => r.name).filter((n) => /\.js(\?|$)/.test(n)))
    let carried = 0
    for (const s of scripts) if (/__award|portfolio:award|portfolio:repeat-event/.test(await (await p.request.get(s)).text())) carried++
    check(scripts.length > 3 && carried === 0, `none of the ${scripts.length} downloaded scripts contains a shortcut`)
  }
  await ctx.close()
})

await section('calm', async () => {
  const { ctx, p } = await open({ found: needs(true), voucher: null })
  await wait(p, 2500)
  const scripts = await p.evaluate(() => performance.getEntriesByType('resource').map((r) => r.name).filter((n) => /\.js(\?|$)/.test(n)))
  let carried = 0
  for (const s of scripts) if (/Idris now owes you|prize for the thorough|Wish claim/.test(await (await p.request.get(s)).text())) carried++
  check(scripts.length > 0 && carried === 0, `Calm downloads none of the voucher (${scripts.length} scripts checked)`)
  check((await count(p, '.wish')) === 0 && (await stored(p)) === null, 'Calm issues nothing, even with everything saved')
  await ctx.close()
})

await section('computer', async () => {
  const total = ids(true).length
  const { ctx, p, sent } = await chaos({ found: without(needs(true), 'idris') })
  await wait(p, 1500)
  check((await count(p, '.wish')) === 0 && (await stored(p)) === null, 'one secret short: no voucher')
  check((await counter(p)).includes(`${total - 2}/${total}`), `counter before: ${total - 2}/${total}`)
  await openList(p)
  check((await p.locator('.ach li.wish-tease').innerText().catch(() => '')) === TEASE, 'the list carries the one cryptic line')
  check((await count(p, '.wish-reopen')) === 0, 'and no voucher button yet')
  check(!/wish|voucher/i.test(await p.locator('body').innerText()), 'nowhere on the page says wish or voucher: it is a surprise')
  const teaseSeen = await p.locator('.ach li.wish-tease').evaluate((e) => { const r = e.getBoundingClientRect(); const t = document.elementFromPoint(r.left + 20, r.top + r.height / 2); return t === e || e.contains(t) })
  check(teaseSeen, 'the line is visible without scrolling the long list')
  await shot(p, 'list-before')
  await openList(p)

  const last = await summonThenClose(p)
  check(last.up && last.early === 0, "the last secret's own show plays first: no voucher over it")
  check(await seen(p, '.wish-card', 12000), 'then the voucher arrives by itself')
  await wait(p, 1100)
  await shot(p, 'voucher-computer')
  const text = await cardText(p)
  const v = await stored(p)
  check(text.includes(TEXT), "the owner's words, exactly")
  check(text.includes(FINE), 'the fine print, exactly')
  check(!/under an hour|One per person|first 10 people/i.test(text), 'no other line of limits under it')
  check(/certificate of one small wish/i.test(text) && /To claim it, mail idris\.connected@gmail\.com/.test(text), 'it is a certificate, and says to mail to claim it')
  check(text.split(/\s+/).length <= 95, `few words on it (${text.split(/\s+/).length})`)
  check(/^WISH-\d{8}-[0-9A-HJKMNP-TV-Z]{6}$/.test(v.code) && text.includes(v.code), `a dated voucher code is shown (${v.code})`)
  const today = await p.evaluate(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` })
  const months = (v.expires.slice(0, 4) - v.issued.slice(0, 4)) * 12 + (v.expires.slice(5, 7) - v.issued.slice(5, 7))
  check(v.issued === today && months === 6, `issued today, good for six months (${v.issued} to ${v.expires})`)
  check(/solved clean/i.test(await p.locator('.wish-stamp').first().innerText()), 'stamped Solved clean')
  check((await counter(p)).includes(`${total - 1}/${total}`) && (await count(p, '.remix-flush')) === 0, `counter ${total - 1}/${total}: no Remix without the legendary line`)
  check(v.seen === false, 'not marked seen while it is still open')
  const href = await p.locator('.wish-claim').getAttribute('href')
  const mail = new URL(href), q = new URLSearchParams(mail.search.replace(/\+/g, '%2B'))
  check(mail.protocol === 'mailto:' && mail.pathname === 'idris.connected@gmail.com', 'Claim opens an email to idris.connected@gmail.com')
  check(q.get('subject').includes(v.code) && q.get('body').includes(v.code) && q.get('body').includes(v.issued), 'with the code and the date filled in')
  check(q.get('body').includes('Which secret took you longest?') && q.get('body').includes('Solved clean'), 'and the question, and how it was solved')
  check(await p.evaluate(() => document.activeElement?.classList.contains('wish-card')), 'focus is on the card, so a stray Enter opens no mail program')
  await focusPage(p); await sayWord(p, 'coffee'); await type(p, 'sudo'); await wait(p, 900)
  check((await count(p, '.coffee-brew, .coffee-flood, .sudo-win')) === 0, 'typing behind the voucher does nothing')
  for (let i = 0; i < 7; i++) await p.keyboard.press('Tab')
  check(await p.evaluate(() => !!document.activeElement?.closest('.wish-card')), 'Tab stays inside the voucher')
  await p.locator('.wish-dim').click({ position: { x: 8, y: 8 }, force: true })
  await wait(p, 400)
  check((await count(p, '.wish-card')) === 1, 'a stray click outside does not throw it away')
  // the certificate to keep: drawn in the browser, and nothing is asked of any server for it
  const asked = sent.length
  const [file] = await Promise.all([p.waitForEvent('download', { timeout: 15000 }), p.locator('.wish-save').click()])
  const bytes = readFileSync(await file.path())
  check(file.suggestedFilename() === `wish-certificate-${v.code}.png`, `Download saves ${file.suggestedFilename()}`)
  check(bytes.subarray(1, 4).toString() === 'PNG' && bytes.readUInt32BE(16) === 1754 && bytes.readUInt32BE(20) === 1240 && bytes.length > 40000, `a full A4 picture (${bytes.readUInt32BE(16)} x ${bytes.readUInt32BE(20)}, ${Math.round(bytes.length / 1024)} KB)`)
  if (SHOTS) writeFileSync(`${SHOTS}/certificate.png`, bytes)
  await wait(p, 500)
  check(/Certificate saved\./.test(await cardText(p)), 'and says it saved it')
  check(!sent.slice(asked).some((s) => /POST |wish-claim|\bWISH-/.test(s) && !s.startsWith('blob:')), 'nothing about it leaves the browser')
  await p.locator('.wish-details').click()
  await wait(p, 500)
  const copied = await p.evaluate(() => navigator.clipboard.readText())
  check(copied.includes(v.code) && copied.includes('idris.connected@gmail.com') && copied.includes('Which secret took you longest?'), 'without a mail program, Copy gives the address and the whole message')
  check(/Copied\. Send it to idris\.connected@gmail\.com\./.test(await cardText(p)), 'and says where to send it')
  await p.locator('.wish-claim').evaluate((a) => a.addEventListener('click', (e) => e.preventDefault(), { once: true }))
  await p.locator('.wish-claim').click()
  await wait(p, 500)
  // a computer with no mail app does nothing at all with a mail link: the window says what to do, and the details are ready to paste
  check(/Nothing opened\? The details are copied\./.test(await cardText(p)) && (await p.evaluate(() => navigator.clipboard.readText())).includes(v.code), 'after Claim: what to do if nothing opened, with the details copied')
  await p.evaluate(() => { window.__opened = []; window.open = (u, t, f) => { window.__opened.push([String(u), t, f]); return null } })
  await p.locator('.wish-gmail').click()
  const [went] = await p.evaluate(() => window.__opened)
  check(!!went && went[0].startsWith('https://mail.google.com/mail/?view=cm') && decodeURIComponent(went[0]).includes(v.code) && /noopener/.test(went[2]), 'Open in Gmail: the same email, in a new tab that cannot reach back')
  check((await p.locator('.wish-card a[href*="mail.google"]').count()) === 0, 'it is a button, so the visit counter never sees an address with the code')
  await wait(p, 1200)
  check((await count(p, '.wish-card')) === 1, 'the voucher stays up after Claim')
  check(await closeVoucher(p), 'Escape closes the voucher')
  check((await mode(p)) === 'chaos', 'and only the voucher: Chaos stays')
  check((await stored(p)).seen === true, 'now marked seen')

  await openList(p)
  check((await count(p, '.wish-tease')) === 0 && (await count(p, '.wish-reopen')) === 1, 'the cryptic line gives way to "Your wish voucher"')
  await shot(p, 'list-after')
  await p.locator('.wish-reopen').click()
  check(await seen(p, '.wish-card', 800), 'it reopens at once')
  check((await cardText(p)).includes(v.code), 'with the same code')
  await p.locator('.wish-x').click()
  check(await gone(p, '.wish', 3000), 'the X closes it')

  await p.reload({ waitUntil: 'load' }); await enterChaos(p); await closeEndCard(p); await wait(p, 4500)
  check((await count(p, '.wish')) === 0, 'next visit: it does not pop up again')
  await openList(p)
  await p.locator('.wish-reopen').click()
  check(await seen(p, '.wish-card', 800) && (await cardText(p)).includes(v.code), 'and is still in the list')
  check(!sent.some((s) => s.includes(v.code) || /Wish claim|longest/.test(s)), `the code never leaves the browser (${sent.length} requests checked)`)
  await ctx.close()
})

await section('help', async () => {
  const { ctx, p } = await chaos({ found: without(needs(true), 'idris'), help: { coffee: 3, cat: 1 } })
  await summonThenClose(p)
  check(await seen(p, '.wish-card', 12000), 'hints count: the voucher still arrives')
  check(/solved with help/i.test(await p.locator('.wish-stamp').first().innerText()), 'stamped Solved with help when an answer was used')
  check(decodeURIComponent(await p.locator('.wish-claim').getAttribute('href')).includes('Solved with help'), 'and the email says so')
  await wait(p, 900)
  await shot(p, 'voucher-help')
  await ctx.close()
})

await section('remix', async () => {
  const total = ids(true).length
  const { ctx, p } = await chaos({ found: without(ids(true), 'idris') }) // the legendary line already seen: this one completes everything
  await summonThenClose(p)
  check(await seen(p, '.wish-card', 12000), 'completing everything: the voucher comes first')
  await wait(p, 3500)
  check((await count(p, '.remix-flush')) === 0 && (await counter(p)).includes(`${total}/${total}`), `Remix waits while it is open: still ${total}/${total}`)
  check(!/legendary line is optional/.test(await cardText(p)), 'no note about the legendary line: it was found')
  const code = (await stored(p)).code
  const t0 = Date.now()
  await closeVoucher(p)
  check(await seen(p, '.remix-statement', 4000), 'closed: now the Remix flush starts')
  check(Date.now() - t0 > 450, `after a breath (${Date.now() - t0} ms)`)
  check(await gone(p, '.remix-flush', 40000), 'the flush runs to the end')
  await wait(p, 1500)
  check((await found(p)).length === 0, 'the count is back to zero')
  check((await stored(p)).code === code, 'the voucher survived the reset')
  check(/0\/\d+/.test(await counter(p)), `the achievements button stays at 0 so the voucher is not lost (${await counter(p)})`)
  await openList(p)
  await p.locator('.wish-reopen').click()
  check(await seen(p, '.wish-card', 800) && (await cardText(p)).includes(code), 'and it reopens after the reset')
  await ctx.close()
})

await section('second-run', async () => {
  const { ctx, p } = await chaos({ found: without(ids(true), 'idris'), voucher: OLD_VOUCHER })
  await focusPage(p); await sayWord(p, 'idris')
  await seen(p, '.remix-statement', 8000)
  check((await count(p, '.remix-statement')) === 1, 'a later run: Remix flushes at once, as before')
  await wait(p, 2500)
  check((await count(p, '.wish')) === 0 && (await stored(p)).code === OLD_VOUCHER.code, 'no second wish')
  await ctx.close()
})

await section('unclosed', async () => {
  const { ctx, p } = await chaos({ found: ['moon', 'roll'], voucher: { ...OLD_VOUCHER, expires: '2099-01-01', seen: false } }, { endCard: false })
  check(await seen(p, '.wish-card', 8000), 'a voucher never closed (the tab was shut) is shown on the next Chaos visit')
  await ctx.close()
})

await section('console-last', async () => {
  const { ctx, p } = await chaos({ found: without(needs(true), 'snack') })
  await p.locator('.sudo-live').waitFor({ state: 'attached', timeout: 30000 })
  await focusPage(p); await type(p, 'sudo')
  await seen(p, '.sudo-win')
  await p.locator('#sudo-input').fill('make me a sandwich'); await p.keyboard.press('Enter')
  await wait(p, 5200)
  check((await stored(p)) !== null, 'last secret found inside the console: the voucher is issued at that moment')
  check((await count(p, '.wish')) === 0, 'and waits while the console is open')
  await p.keyboard.press('Escape')
  check(await seen(p, '.wish-card', 6000), 'console closed: the voucher arrives')
  await ctx.close()
})

await section('wipe-last', async () => {
  const { ctx, p } = await chaos({ found: without(needs(true), 'rootkit') })
  await p.locator('.sudo-live').waitFor({ state: 'attached', timeout: 30000 })
  await focusPage(p); await type(p, 'sudo')
  await seen(p, '.sudo-win')
  await p.locator('#sudo-input').fill('rm -rf /'); await p.keyboard.press('Enter')
  check(await seen(p, '.wipe', 8000), 'the pretend wipe runs')
  await wait(p, 2500)
  check((await count(p, '.wish')) === 0, 'no voucher during the wipe')
  await gone(p, '.wipe', 15000)
  check(await seen(p, '.wish-card', 8000), 'the voucher follows once everything is back')
  await ctx.close()
})

await section('moon-last', async () => {
  const { ctx, p } = await chaos({ found: without(needs(true), 'moon') }, { endCard: false })
  await p.locator('.moon').click()
  await wait(p, 3000)
  check((await stored(p)) !== null && (await count(p, '.wish')) === 0, 'Moon last: issued, and held while the page falls')
  await seen(p, '.pile-x', 12000)
  await closeEndCard(p)
  await wait(p, 1200)
  check((await count(p, '.wish')) === 0, 'still held over the fallen page')
  await p.locator('.pile-x').click()
  await wait(p, 2000)
  check((await count(p, '.wish')) === 0, 'still held while the page is put back')
  await gone(p, '.wait-note', 40000)
  await closeEndCard(p)
  check(await seen(p, '.wish-card', 10000), 'page restored: the voucher arrives')
  await ctx.close()
})

await section('ending-first', async () => {
  const { ctx, p } = await chaos({ found: without(needs(true), 'everything') }, { endCard: false })
  check(await seen(p, '.end-card', 8000), 'the ending card opens')
  await wait(p, 2500)
  check((await count(p, '.wish')) === 0, 'the voucher does not pile on top of it')
  await closeEndCard(p)
  check(await seen(p, '.wish-card', 6000), 'it comes when the card is closed')
  await ctx.close()
})

await section('evicted-last', async () => {
  const { ctx, p } = await chaos({ found: without(needs(true), 'evicted') })
  for (let i = 0; i < 16; i++) { await p.locator('.scout-dock').dispatchEvent('click').catch(() => {}); await wait(p, 110) }
  await p.waitForFunction(() => document.documentElement.dataset.mode === 'calm', null, { timeout: 8000 }).catch(() => {})
  check((await mode(p)) === 'calm', 'the robot throws the visitor out')
  check(await seen(p, '.wish-card', 10000), 'the voucher still arrives, in Calm')
  await wait(p, 900)
  await shot(p, 'voucher-evicted')
  await closeVoucher(p)
  check((await stored(p)).seen === true, 'and closes')
  await ctx.close()
})

await section('restore-code', async () => {
  const one = await chaos({ found: needs(true), voucher: OLD_VOUCHER })
  await one.p.locator('.hb-btn').click()
  await one.p.getByRole('button', { name: 'Save progress' }).click()
  const code = await one.p.locator('.hb-code input').inputValue()
  await one.ctx.close()
  const { ctx, p } = await chaos({ found: ['moon'] }, { endCard: false })
  await p.locator('.hb-btn').click()
  await p.getByRole('button', { name: 'Restore progress' }).click()
  await p.locator('.hb-code input').fill(code); await p.locator('.hb-code button[type="submit"]').click()
  await closeEndCard(p)
  await wait(p, 5000)
  check((await count(p, '.wish')) === 0 && (await stored(p)) === null, 'a save code holding everything earns no voucher')
  check(/only count when done in this browser/.test(await p.locator('.hb-progress').innerText().catch(() => '')) , 'and the restore says that some things have to be done here')
  // done again here, they count; the voucher comes with the last of them (a test build can give them directly)
  if (await p.evaluate(() => typeof window.__award === 'function')) {
    const need = needs(true)
    await p.evaluate((l) => l.forEach((a) => window.__award(a)), need.slice(0, -1))
    await wait(p, 4000)
    check((await stored(p)) === null, 'one still only restored: no voucher yet')
    await p.evaluate((a) => window.__award(a), need.at(-1))
    check(await seen(p, '.wish-card', 15000), 'the last one done here: the voucher arrives')
  }
  await ctx.close()
})

await section('computer-with-phone-set', async () => {
  const { ctx, p } = await chaos({ found: needs(false) })
  await wait(p, 2500)
  check((await count(p, '.wish')) === 0 && (await stored(p)) === null, 'on a computer the keyboard secrets are needed too')
  await ctx.close()
})

/** A finger rather than an instant tap: down, a moment, up. The phone menu once closed itself in between. */
const press = async (ctx, p, loc) => {
  const box = await loc.boundingBox()
  const cdp = await ctx.newCDPSession(p)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }] })
  await wait(p, 110)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
}

// a phone must be able to earn every hidden word, or its voucher could never be reached
await section('phone-words', async () => {
  const { browserName, defaultBrowserType, ...device } = devices['iPhone 13']
  for (const [word, ach] of [['cat', 'cat'], ['idris', 'idris'], ['coffee', 'coffee'], ['cookie', 'cookie'], ['roll', 'roll'], ['omae', 'omae']]) {
    const { ctx, p } = await chaos({ found: [], device })
    await press(ctx, p, p.locator('.corner-fab')); await wait(p, 400)
    if (await p.locator('.cmd-chips .chip', { hasText: word }).count()) await press(ctx, p, p.locator('.cmd-chips .chip', { hasText: word }))
    else {
      await press(ctx, p, p.locator('.cmdbox input')); await wait(p, 300)
      await p.locator('.cmdbox input').fill(word)
      await press(ctx, p, p.locator('.cmdbox button[type="submit"]'))
    }
    // the cookie banner waits for a deliberate "Eat it" before the feast that earns it
    if (word === 'cookie') await press(ctx, p, p.locator('.cookie .btn'))
    const got = await p.waitForFunction((a) => !!JSON.parse(localStorage.getItem('chaos-progress') ?? '{"found":{}}').found[a], ach, { timeout: 20000 }).then(() => true, () => false)
    check(got, `phone: "${word}" can be run by touch and is earned`)
    check(!(await p.evaluate(() => document.documentElement.classList.contains('corner-open'))), `phone: the menu gets out of the way after "${word}"`)
    await ctx.close()
  }
})

// the scattered name once flew past the edge, widened the page, and moved the word box away from under the finger
await section('phone-steady', async () => {
  for (const name of ['iPhone 13', 'Pixel 7']) {
    const { browserName, defaultBrowserType, ...device } = devices[name]
    let widest = 0, breaks = 0
    for (let visit = 0; visit < 3; visit++) {
      const { ctx, p } = await open({ found: [], device })
      await enterChaos(p)
      const r = await p.evaluate(async () => {
        let max = 0, scattered = 0
        const t0 = performance.now()
        await new Promise((done) => {
          const tick = () => {
            max = Math.max(max, innerWidth, document.documentElement.scrollWidth)
            if (document.querySelector('h1[data-name][data-broken]')) scattered++
            if (performance.now() - t0 < 6000) requestAnimationFrame(tick); else done()
          }
          tick()
        })
        return { max, scattered }
      })
      widest = Math.max(widest, r.max); if (r.scattered) breaks++
      await ctx.close()
    }
    check(breaks > 0 && widest <= device.viewport.width, `${name}: the page keeps the screen's width while the name scatters (widest ${widest}, screen ${device.viewport.width}, scattered in ${breaks} of 3 visits)`)
  }
})

for (const name of ['iPhone 13', 'Pixel 7']) {
  await section(name === 'iPhone 13' ? 'phone' : 'phone2', async () => {
    const total = ids(false).length
    const { browserName, defaultBrowserType, ...device } = devices[name]
    const { ctx, p } = await chaos({ found: without(needs(false), 'idris'), device })
    check((await count(p, '.wish')) === 0, `${name}: one short, nothing yet`)
    await p.locator('.corner-fab').tap(); await wait(p, 400)
    await p.locator('.ach > .btn').first().tap(); await wait(p, 400)
    check((await p.locator('.ach li.wish-tease').innerText().catch(() => '')) === TEASE, `${name}: the cryptic line is in the list`)
    await wait(p, 300)
    const list = await p.evaluate(() => {
      const ul = document.querySelector('.ach ul'), r = ul.getBoundingClientRect(), btn = document.querySelector('.ach > .btn').getBoundingClientRect(), snd = document.querySelector('.sfx-btn').getBoundingClientRect()
      const covered = [...ul.querySelectorAll('li')].filter((li) => { const x = li.getBoundingClientRect(); const foot = ul.querySelector('.wish-tease').getBoundingClientRect(); if (x.top < r.top - 1 || x.bottom > r.bottom + 1 || (!li.matches('.wish-tease') && x.bottom > foot.top)) return false; /* rows passing under the pinned line are meant to */ const t = document.elementFromPoint(x.left + 30, x.top + x.height / 2); return !(t === li || li.contains(t)) }).length
      return { tall: Math.round(r.height), inside: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight, scrolls: ul.scrollHeight > ul.clientHeight, covered, clash: btn.top < snd.bottom && snd.top < btn.bottom }
    })
    check(list.tall >= 250 && list.inside && list.scrolls && list.covered === 0, `${name}: the achievements list is a readable, scrolling card with nothing over it (${JSON.stringify(list)})`)
    check(!list.clash, `${name}: its button no longer sits on the sound button`)
    await shot(p, `phone-list-before-${name.replace(/ /g, '-')}`)
    await p.locator('.ach > .btn').first().tap(); await wait(p, 300)
    await press(ctx, p, p.locator('.cmd-chips .chip', { hasText: 'idris' }))
    await seen(p, '.summon', 6000); await wait(p, 1500)
    await p.locator('.summon').tap({ position: { x: 12, y: 12 } }).catch(() => {})
    await gone(p, '.summon', 20000)
    check(await seen(p, '.wish-card', 12000), `${name}: the voucher arrives with the ${total - 1} secrets a phone offers`)
    await wait(p, 1100)
    await shot(p, `voucher-${name.replace(/ /g, '-')}`)
    const m = await p.evaluate(() => {
      const c = document.querySelector('.wish-card'), r = c.getBoundingClientRect()
      const small = [...c.querySelectorAll('p, dt, dd, a, button')].filter((e) => e.textContent.trim() && parseFloat(getComputedStyle(e).fontSize) < 14).map((e) => e.className || e.tagName)
      const x = document.querySelector('.wish-x').getBoundingClientRect()
      const claim = document.querySelector('.wish-claim').getBoundingClientRect()
      return { fits: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight, side: c.scrollWidth - c.clientWidth, small, x: Math.min(x.width, x.height), claim: claim.height, claimSeen: claim.bottom <= innerHeight }
    })
    check(m.fits && m.side <= 0, `${name}: the card fits the screen, nothing sideways`)
    check(m.small.length === 0, `${name}: no text under 14px ${m.small.join()}`)
    check(m.x >= 44 && m.claim >= 44 && m.claimSeen, `${name}: close and claim are full-size and claim is on screen`)
    await p.locator('.wish-x').tap()
    check(await gone(p, '.wish', 3000), `${name}: closes with a tap`)
    await p.locator('.corner-fab').tap(); await wait(p, 300)
    if (!(await count(p, '.wish-reopen'))) { await p.locator('.ach > .btn').first().tap(); await wait(p, 300) }
    const box = await p.locator('.wish-reopen').boundingBox()
    check(!!box && box.height >= 44 && box.x >= 0 && box.x + box.width <= device.viewport.width, `${name}: the voucher button in the menu is on screen and full-size`)
    await shot(p, `phone-list-after-${name.replace(/ /g, '-')}`)
    await p.locator('.wish-reopen').tap()
    check(await seen(p, '.wish-card', 800), `${name}: reopens from the list`)
    await ctx.close()
  })
}

await section('expired', async () => {
  const { ctx, p } = await chaos({ found: ['moon'], voucher: OLD_VOUCHER }, { endCard: false })
  await openList(p)
  await p.locator('.wish-reopen').click()
  await seen(p, '.wish-card'); await wait(p, 900)
  check(/expired/i.test(await p.locator('.wish-stamp.over').innerText().catch(() => '')), 'after six months it is stamped Expired')
  check((await count(p, '.wish-claim, .wish-copy')) === 0, 'and cannot be claimed')
  await shot(p, 'voucher-expired')
  await ctx.close()
})

await section('sizes', async () => {
  for (const [w, h] of [[320, 568], [1024, 600], [844, 390], [1920, 1080]]) {
    const { ctx, p } = await chaos({ found: ['moon'], voucher: { ...OLD_VOUCHER, expires: '2099-01-01', seen: false }, device: { viewport: { width: w, height: h } } }, { endCard: false })
    await seen(p, '.wish-card', 8000); await wait(p, 900)
    await p.waitForFunction(() => document.querySelector('.wish-card').getAnimations({ subtree: true }).every((a) => a.playState === 'finished'), null, { timeout: 5000 }).catch(() => {}) // the stamp, still landing, counts as extra width
    const m = await p.evaluate(() => {
      const c = document.querySelector('.wish-card'), r = c.getBoundingClientRect()
      const x = document.querySelector('.wish-x').getBoundingClientRect()
      const top = document.elementFromPoint(x.left + x.width / 2, x.top + x.height / 2)
      c.scrollTop = c.scrollHeight
      const lastLine = [...c.querySelectorAll('.wish-small')].pop().getBoundingClientRect()
      return { fits: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight, side: c.scrollWidth - c.clientWidth, x: !!top?.closest('.wish-x'), end: lastLine.bottom <= innerHeight + 1 }
    })
    check(m.fits && m.side <= 0 && m.x && m.end, `${w}x${h}: fits, X reachable, the last line can be scrolled to (${JSON.stringify(m)})`)
    await p.evaluate(() => { document.querySelector('.wish-card').scrollTop = 0 })
    const claimSeen = await p.evaluate(() => document.querySelector('.wish-claim').getBoundingClientRect().bottom <= document.querySelector('.wish-card').getBoundingClientRect().bottom - 3)
    check(claimSeen, `${w}x${h}: the claim button is in view without scrolling`)
    await shot(p, `voucher-${w}x${h}`)
    await ctx.close()
  }
})

await section('reduced', async () => {
  const { ctx, p } = await chaos({ found: ['moon'], voucher: { ...OLD_VOUCHER, expires: '2099-01-01', seen: false }, device: { reducedMotion: 'reduce' } }, { endCard: false })
  check(await seen(p, '.wish-card', 8000), 'reduced motion: the voucher arrives')
  check((await p.locator('.wish-card').evaluate((e) => getComputedStyle(e).animationName)) === 'wish-fade', 'it only fades in')
  await closeVoucher(p)
  check((await count(p, '.wish')) === 0, 'and closes')
  await ctx.close()
})

await section('ja', async () => {
  const { ctx, p } = await open({ found: ['moon'], voucher: { ...OLD_VOUCHER, expires: '2099-01-01', seen: true }, lang: 'ja' })
  await p.getByRole('button', { name: 'カオスに入る' }).click()
  await p.locator('.gate .notice-go').click()
  await p.evaluate(() => document.querySelector('.crawl-inner')?.dispatchEvent(new Event('animationend', { bubbles: true })))
  await p.getByRole('button', { name: 'OK', exact: true }).click()
  for (let i = 0; i < 12 && (await count(p, '.gate')); i++) {
    await p.locator('.gate .gate-card .gate-actions button').last().click().catch(() => {}) // the second button is always "yes"
    await wait(p, 80)
  }
  await seen(p, '.ach', 30000)
  if (await p.locator('.sudo-reveal').waitFor({ timeout: 6000 }).then(() => true, () => false)) { await p.keyboard.press('Escape'); await gone(p, '.sudo-reveal') }
  await wait(p, 2000)
  await openList(p)
  await p.locator('.wish-reopen').click()
  await seen(p, '.wish-card'); await wait(p, 900)
  const text = await cardText(p)
  check(/ロボットが証人です/.test(text) && /有効期限は6か月/.test(text) && !/先着10名/.test(text) && /2026年1月1日/.test(text), 'Japanese: the voucher, its fine print and its date')
  check(decodeURIComponent(await p.locator('.wish-claim').getAttribute('href')).includes('いちばん時間がかかった秘密はどれですか？'), 'and the email asks the question in Japanese')
  await shot(p, 'voucher-ja')
  await ctx.close()
})

check(errors.length === 0, `no page errors ${errors.slice(0, 3).join(' | ')}`)
await b.close()
console.log(bad ? `${bad} FAILED, ${good} passed` : `all ${good} passed`)
process.exit(bad ? 1 : 0)
