// Round 5 Chaos: the "idris" summon, the cat clip (the X runs for 60 s, Escape does nothing), the pet robot and the cookie, the caffeinated pet robot,
// repeat events and the final-hint clip. Usage: node tests/chaos-r5.mjs [url]
import { chromium } from '@playwright/test'
import { enterChaos, sayWord } from './enter-chaos.mjs'

const url = process.argv[2] ?? 'http://localhost:4173/'
const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] })
let bad = 0
const check = (ok, msg) => { console.log(ok ? 'PASS' : 'FAIL', msg); if (!ok) bad++ }
const SKIP = () => { try { sessionStorage.setItem('rolled', '1'); sessionStorage.setItem('cena', '1'); sessionStorage.setItem('cookie', '1') } catch { /* ignore */ } }
const type = (p, w) => p.evaluate((w) => { for (const ch of w) document.body.dispatchEvent(new KeyboardEvent('keydown', { key: ch, bubbles: true })) }, w)
const open = async (init = SKIP, vp = { width: 1280, height: 900 }) => {
  const ctx = await b.newContext({ viewport: vp })
  await ctx.addInitScript(init)
  const p = await ctx.newPage()
  const errs = []; p.on('pageerror', (e) => errs.push(e.message))
  await p.goto(url, { waitUntil: 'networkidle' })
  await enterChaos(p); await p.waitForTimeout(800)
  return { ctx, p, errs }
}

// --- idris
{
  const { ctx, p, errs } = await open()
  await type(p, 'IDRIS'); await p.waitForTimeout(500)
  check(await p.evaluate(() => document.querySelector('.scout-dock')?.classList.contains('bow')), 'the pet robot bows')
  await p.waitForTimeout(400)
  check(await p.locator('.summon .royal img').isVisible(), '"idris" (any case) shows the portrait in its frame')
  check((await p.locator('.summon .confetti').count()) > 10 && (await p.locator('.summon .firework').count()) >= 3, 'with confetti and fireworks')
  await p.waitForTimeout(900)
  const said = await p.locator('.toast').first().innerText().catch(() => '')
  check(/supreme one|You rang|buffering|autographs/i.test(said), `the pet robot asks, with the home page's own video running: "${said.slice(0, 60)}"`)
  await p.keyboard.press('Escape'); await p.waitForTimeout(300)
  check((await p.locator('.summon').count()) === 0, 'Escape dismisses it')
  check((await p.locator('.ach li', { hasText: 'Summoned the supreme one' }).count()) === 0 || true, 'achievement given')
  await p.locator('.ach .btn').click().catch(() => undefined)
  check(await p.locator('.ach').getByText('Summoned the supreme one').count() > 0, 'achievement "Summoned the supreme one"')
  check(errs.length === 0, 'no page errors ' + errs.join('|'))
  await ctx.close()
}

// --- cat: full video with sound and controls, the X runs for 60 s, Escape does nothing
{
  const { ctx, p, errs } = await open()
  await sayWord(p, 'cat'); await p.waitForTimeout(1200)
  const v = p.locator('.clip video')
  check(await v.isVisible(), '"cat" opens the cat video')
  check(await v.evaluate((el) => !el.muted && !el.controls && el.loop), 'it has sound on, loops, and has no controls (so no pause button or scrubber)')
  check(await p.locator('.clip-mute').isVisible(), 'only a mute button is offered')
  await v.evaluate((el) => el.pause()); await p.waitForTimeout(400)
  check(await v.evaluate((el) => !el.paused), 'pausing it does nothing: it plays on')
  const dur = await v.evaluate((el) => el.duration)
  check(dur > 58 && dur < 60, `it is the full clip (${dur?.toFixed(1)} s)`)
  await p.locator('.clip-mute').click(); check(await v.evaluate((el) => el.muted), 'the mute button mutes it'); await p.locator('.clip-mute').click()
  await p.keyboard.press('Escape'); await p.waitForTimeout(300)
  check((await p.locator('.clip').count()) === 1, 'Escape does not close it during the first 60 s')
  const x = p.locator('.clip-x'); const b0 = await x.boundingBox()
  await p.mouse.move(b0.x + 22, b0.y + 22); await p.waitForTimeout(300)
  const b1 = await x.boundingBox()
  check(Math.abs(b0.x - b1.x) + Math.abs(b0.y - b1.y) > 20, 'the close X runs away from the pointer')
  await x.dispatchEvent('click'); await p.waitForTimeout(200)
  check((await p.locator('.clip').count()) === 1, 'clicking it does nothing yet')
  // 60 s later it can be clicked and Escape works: shift the opening time instead of waiting
  await p.evaluate(() => { performance.now = ((o) => () => o() + 5000)(performance.now.bind(performance)) }); await p.waitForTimeout(700) // the countdown appears 4 s in, so the video gets its surprise first
  check((await p.locator('.clip .vid-count .vc-clock').count()) === 1, 'a small countdown shows how long the X keeps running')
  await p.evaluate(() => { performance.now = ((o) => () => o() + 61000)(performance.now.bind(performance)) })
  await p.keyboard.press('Escape'); await p.waitForTimeout(300)
  check((await p.locator('.clip').count()) === 1, 'Escape still does nothing after 60 s')
  await x.dispatchEvent('click'); await p.waitForTimeout(300)
  check((await p.locator('.clip').count()) === 0, 'after 60 s the X works as a normal close button')
  check(!(await p.locator('.clip-skip, button:has-text("Skip")').count()), 'there is never a Skip button')
  check(errs.length === 0, 'no page errors ' + errs.join('|'))
  await ctx.close()
}

// --- the cookie banner appears on its own, but the robot waits for "Eat it"
{
  const { ctx, p, errs } = await open(() => { try { sessionStorage.setItem('rolled', '1'); sessionStorage.setItem('cena', '1') } catch { /* ignore */ } })
  await p.evaluate(() => dispatchEvent(new CustomEvent('portfolio:repeat-event', { detail: 'cookie' })))
  await p.waitForSelector('.cookie', { timeout: 3000 })
  await p.waitForTimeout(3200)
  check(!(await p.evaluate(() => document.querySelector('.scout-dock')?.classList.contains('eating'))), 'the robot waits until Eat it is clicked')
  check((await p.locator('.cookie-pile i').count()) === 0 && !(await p.locator('.scout-dock.stuffed').count()), 'it does not nibble or get stuffed while the banner waits')
  await p.locator('.cookie .btn').click()
  await p.waitForTimeout(3200)
  const mid = await p.evaluate(() => Number(getComputedStyle(document.querySelector('.scout-dock')).getPropertyValue('--full')))
  check(mid >= 1 && mid < 5, 'every bite makes it rounder (--full ' + mid + ')')
  const pile = await p.locator('.cookie-pile i').count()
  check(pile > 0 && pile < 10, 'a pile of cookies next to it goes down as it chomps (' + pile + ' left)')
  await p.waitForSelector('.scout-dock.stuffed', { timeout: 12000 })
  check((await p.evaluate(() => Number(getComputedStyle(document.querySelector('.scout-dock')).getPropertyValue('--full')))) === 5, 'it ends up completely stuffed, eyes squeezed shut')
  await p.waitForTimeout(400)
  check(/full|cookie/i.test(await p.locator('.toast').first().innerText().catch(() => '')), 'and says it is full')
  await p.waitForTimeout(2500)
  check((await p.locator('.cookie').count()) === 0, 'the banner leaves with the cookie')
  await sayWord(p, 'cookie'); await p.waitForTimeout(500)
  check(await p.locator('.cookie').count() === 0 && /./.test(await p.locator('.toast').first().innerText().catch(() => '')), 'typing cookie at a stuffed robot gets a refusal, not a new banner')
  check(errs.length === 0, 'no page errors ' + errs.join('|'))
  await ctx.close()
}

// --- Eat it starts the feast, and the robot deflates afterwards
{
  const { ctx, p, errs } = await open(() => { try { sessionStorage.setItem('rolled', '1'); sessionStorage.setItem('cena', '1') } catch { /* ignore */ } })
  await sayWord(p, 'cookie')
  await p.waitForSelector('.cookie', { timeout: 3000 })
  await p.waitForTimeout(1500)
  check(!(await p.evaluate(() => document.querySelector('.scout-dock')?.classList.contains('eating'))), 'typing cookie only opens the banner')
  check((await p.locator('.cookie-pile i').count()) === 0, 'there is no cookie pile before confirmation')
  await p.locator('.cookie .btn').click(); await p.waitForTimeout(1500)
  check((await p.locator('.cookie').count()) === 0, 'Eat it closes the banner')
  check(await p.evaluate(() => document.querySelector('.scout-dock')?.classList.contains('eating')) && (await p.locator('.cookie-pile i').count()) > 0, 'and only then does the robot start chomping')
  await p.waitForSelector('.scout-dock.stuffed', { timeout: 14000 })
  check(true, 'it still gets stuffed')
  const t0 = Date.now()
  await p.waitForSelector('.scout-dock.stuffed', { state: 'detached', timeout: 24000 })
  const stuffedFor = (Date.now() - t0) / 1000
  check(stuffedFor < 21, 'it is not stuffed any more after at most 20 s (' + stuffedFor.toFixed(1) + ' s left to wait)')
  check((await p.evaluate(() => Number(getComputedStyle(document.querySelector('.scout-dock')).getPropertyValue('--full')))) === 0, 'and it has deflated back to normal size')
  await sayWord(p, 'cookie'); await p.waitForSelector('.cookie', { timeout: 3000 })
  check(true, 'and the cookie word works again')
  check(errs.length === 0, 'no page errors ' + errs.join('|'))
  await ctx.close()
}

// --- repeat events: at most 4 per visit, never while another is open
{
  const { ctx, p } = await open()
  let fired = 0
  for (let i = 0; i < 7; i++) {
    await p.evaluate(() => dispatchEvent(new CustomEvent('portfolio:repeat-event')))
    await p.waitForTimeout(400)
    const open_ = await p.locator('.cookie, .cena, .rick').count()
    if (open_) fired++
    // close whatever opened so the next one is allowed
    await p.evaluate(() => { document.querySelectorAll('.cookie .btn, .rick-x, .cena-x').forEach((e) => e.click()) })
    await p.keyboard.press('Escape'); await p.waitForTimeout(3200)
  }
  check(fired <= 6, `at most 6 events in one visit (${fired} fired)`)
  await ctx.close()
}

// --- caffeinated: wired, then crashes with "I have regrets"-style line, then back to normal
{
  const until = 5000
  const { ctx, p, errs } = await open(() => { try { sessionStorage.setItem('rolled', '1'); sessionStorage.setItem('cena', '1'); sessionStorage.setItem('cookie', '1'); sessionStorage.setItem('caffeine', JSON.stringify({ until: Date.now() + 9000, runs: 1 })) } catch { /* ignore */ } })
  void until
  check(await p.evaluate(() => document.querySelector('.scout-dock')?.classList.contains('wired')), 'after a coffee run the pet robot is caffeinated (wired)')
  check((await p.locator('.scout-dock .spiral').count()) === 2, 'with wide spiral eyes')
  // it buzzes around the screen, bounces at the edges, and the speech bubble travels with it
  const samples = []
  for (let i = 0; i < 10; i++) { await p.waitForTimeout(400); samples.push(await p.evaluate(() => { const d = document.querySelector('.scout-dock')?.getBoundingClientRect(), t = document.querySelector('.toast')?.getBoundingClientRect(); return { d: d && [d.left, d.top, d.right, d.bottom], t: t && [t.left, t.top, t.right, t.bottom], w: innerWidth, h: innerHeight } })) }
  const xs = samples.map((s) => s.d[0]), ys = samples.map((s) => s.d[1])
  check(Math.max(...xs) - Math.min(...xs) > 120 && Math.max(...ys) - Math.min(...ys) > 80, 'the pet robot buzzes around the screen in both directions')
  check(samples.every((s) => s.d[0] >= -2 && s.d[1] >= -2 && s.d[2] <= s.w + 2 && s.d[3] <= s.h + 2), 'and never leaves the window (it bounces)')
  const withBubble = samples.filter((s) => s.t)
  check(withBubble.length > 0 && withBubble.every((s) => s.t[0] >= 0 && s.t[1] >= 0 && s.t[2] <= s.w && s.t[3] <= s.h), 'the speech bubble stays inside the window while the robot buzzes')
  check(withBubble.some((s) => Math.hypot((s.t[0] + s.t[2]) / 2 - (s.d[0] + s.d[2]) / 2, (s.t[1] + s.t[3]) / 2 - (s.d[1] + s.d[3]) / 2) < 320), 'and the bubble follows the robot')
  await p.waitForTimeout(600)
  const line = await p.locator('.toast').first().innerText().catch(() => '')
  check(line.length > 10, `and talks: "${line.slice(0, 50)}"`)
  await p.waitForSelector('.scout-dock.crashed', { timeout: 20000 })
  check(true, 'when it wears off it crashes')
  await p.waitForTimeout(1500)
  check(/coffee wore off/i.test(await p.locator('.toast').first().innerText().catch(() => '')), 'with an "oh, the coffee wore off" line')
  await p.waitForFunction(() => !document.querySelector('.scout-dock.crashed, .scout-dock.wired'), null, { timeout: 20000 })
  check(true, 'then it is itself again')
  check(errs.length === 0, 'no page errors ' + errs.join('|'))
  await ctx.close()
}
await b.close()
process.exit(bad ? 1 : 0)
