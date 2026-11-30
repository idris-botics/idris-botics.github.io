// Chaos: shake + rick roll fires after enough scrolling and can be dismissed; rail renders; swarm tabs work.
import { enterChaos } from './enter-chaos.mjs'
import { chromium } from '@playwright/test'
const url = process.argv[2] ?? 'http://localhost:5173/'
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--autoplay-policy=no-user-gesture-required'] })
const p = await b.newPage({ viewport: { width: 1280, height: 800 } })
const errs = []
p.on('pageerror', (e) => errs.push(e.message))
await p.addInitScript(() => { const r = Math.random; void r; Math.random = () => 0.01 }) // every draw is low, so the roll happens
const testUrl = new URL(url)
testUrl.searchParams.set('e2e', '1')
await p.goto(testUrl.href, { waitUntil: 'networkidle' })
let fails = 0
const check = (name, ok) => { if (!ok) fails++; console.log(ok ? 'ok  ' : 'FAIL', name) }

// swarm tabs
await p.locator('#swarm').click({ position: { x: 24, y: 24 } }); await p.locator('.view-tabs .chip').nth(1).click(); await p.locator('.page .play').click(); await p.waitForTimeout(1500) // the simulation lives in the project window now
const tabs = await p.getByRole('button', { name: /^[123]\s+(One robot|Coordination|Docking)/ }).count()
check('swarm wrapper has 3 parts (' + tabs + ')', tabs === 3)
await p.locator('.back').first().click(); await p.waitForTimeout(400)

// chaos rick roll
await enterChaos(p)
await p.waitForTimeout(2200)
for (let i = 0; i < 40; i++) { await p.mouse.wheel(0, 400); await p.waitForTimeout(40); if (await p.locator('html.shake').count()) break }
const shook = await p.locator('html.shake').count()
check('page shakes', shook === 1)
await p.waitForSelector('.rick', { timeout: 6000 }).catch(() => {})
check('rick overlay appears', (await p.locator('.rick').count()) === 1)
check('two dancing robots flank the Rickroll video', (await p.locator('.rick-dancer').count()) === 2 && await p.evaluate(() => {
  const box = document.querySelector('.rick-box')?.getBoundingClientRect()
  const dancers = [...document.querySelectorAll('.rick-dancer')].map((el) => el.getBoundingClientRect())
  return !!box && dancers.length === 2 && dancers[0].right < box.left && dancers[1].left > box.right
}))
await p.waitForFunction(() => {
  const video = document.querySelector('.rick-video')
  return video instanceof HTMLVideoElement && !video.paused && !video.ended
}, null, { timeout: 5000 }).catch(() => {})
check('a comment is rejected while the Rickroll video plays', await p.evaluate(() => window.__comment?.('This should not appear')) === false)
check('no comment toast appears over the video', (await p.locator('.toast').count()) === 0)
check('rail present', (await p.locator('.rail-rocket').count()) === 1)
await p.screenshot({ path: 'tests/out/rick.png' })
await p.keyboard.press('Escape'); await p.waitForTimeout(300)
check('Escape does not close the rick roll', (await p.locator('.rick').count()) === 1)
check('no countdown yet: the video gets its surprise first', (await p.locator('.rick .vid-count').count()) === 0)
await p.evaluate(() => { performance.now = ((o) => () => o() + 5000)(performance.now.bind(performance)) }); await p.waitForTimeout(700) // the countdown appears 4 s in, so the video gets its surprise first
check('a small countdown shows up a few seconds in', (await p.locator('.rick .vid-count .vc-clock').count()) === 1)
await p.evaluate(() => document.querySelector('.rick-x').click())
check('rick dismissed', (await p.locator('.rick').count()) === 0)
check('no page errors', !errs.length)
if (errs.length) console.log(errs.join('\n'))
await b.close()
process.exit(fails ? 1 : 0)
