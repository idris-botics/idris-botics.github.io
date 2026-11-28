// A paragraph clicked in Chaos can shatter into its words and come back. Whatever the language is by then, it must say it in that
// language: it once put a saved copy of the old words back over the new ones. Usage: node tests/shatter.mjs [url]
import { chromium } from '@playwright/test'
import { enterChaos } from './enter-chaos.mjs'

const url = process.argv[2] ?? 'http://localhost:4173/'
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined })
let bad = 0
const check = (ok, msg) => { console.log(ok ? 'PASS' : 'FAIL', msg); if (!ok) bad++ }
const errors = []

for (const [name, k, switchWhile] of [['switched while in pieces', 0, true], ['switched while in pieces, a longer one', 2, true], ['switched after it is back', 1, false]]) {
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } })
  await ctx.addInitScript(() => { try { for (const x of ['rolled', 'cena', 'cookie', 'bugs']) sessionStorage.setItem(x, '1') } catch { /* ignore */ } })
  const p = await ctx.newPage()
  p.on('pageerror', (e) => errors.push(e.message))
  await p.goto(url, { waitUntil: 'load', timeout: 90000 })
  await enterChaos(p)
  await p.waitForTimeout(4500)
  const english = await p.evaluate((n) => {
    const e = [...document.querySelectorAll('main p, main li, main h3')].filter((x) => !x.closest('.sim, .rick, a, button') && x.children.length === 0 && x.textContent.length >= 12 && x.textContent.length <= 420 && x.getBoundingClientRect().width > 0 && /[a-z]{4}/i.test(x.textContent))[n]
    if (!e) return null
    e.dataset.probe = 'x'
    e.scrollIntoView({ block: 'center', behavior: 'instant' })
    return e.textContent
  }, k)
  await p.waitForTimeout(600)
  // the effect is a matter of chance: for this one click it is made certain
  const pieces = await p.evaluate(() => { const real = Math.random; Math.random = () => 0.1; const e = document.querySelector('[data-probe="x"]'); e.click(); Math.random = real; return e.querySelectorAll('.shard').length })
  check(!!english && pieces > 1, `${name}: the paragraph shatters (${pieces} pieces)`)
  const language = () => p.evaluate(() => document.querySelector('.site-header button[lang]').click())
  if (switchWhile) { await language(); await p.waitForTimeout(3800) } else { await p.waitForTimeout(3800); await language(); await p.waitForTimeout(700) }
  const read = () => p.evaluate(() => document.querySelector('[data-probe="x"]')?.textContent ?? '')
  const japanese = await read()
  check(japanese !== english && /[぀-ヿ㐀-鿿]/.test(japanese), `${name}: it reads in Japanese ("${japanese.slice(0, 24)}")`)
  check((await p.locator('[data-probe="x"] .shard').count()) === 0, `${name}: in one piece again`)
  await language(); await p.waitForTimeout(700)
  check((await read()) === english, `${name}: and back in English, word for word`)
  await ctx.close()
}

check(errors.length === 0, `no page errors (${errors.slice(0, 3).join(' | ')})`)
await b.close()
console.log(bad ? `${bad} FAILED` : 'ALL PASSED')
process.exit(bad ? 1 : 0)
