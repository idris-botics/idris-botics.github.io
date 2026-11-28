// The sudo console, end to end: where it exists, every hidden word with and without "sudo", the root versions, the teaching line,
// "sudo estop" before and after it is earned, the reveal, Tab, the manual, the sandwich, the pretend wipe, reduced motion, save codes,
// a tablet with a keyboard, and a touch-only phone where none of it exists. Usage: node tests/sudo.mjs [url]   (SHOTS=dir for screenshots)
import { chromium, devices } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { enterChaos, sayWord } from './enter-chaos.mjs'

const base = process.argv[2] ?? 'http://localhost:5199/'
const url = base + (base.includes('?') ? '&' : '?') + 'e2e=1'
const SHOTS = process.env.SHOTS
if (SHOTS) mkdirSync(SHOTS, { recursive: true })
const ONLY = process.env.ONLY?.split(',')
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--autoplay-policy=no-user-gesture-required'] })
let bad = 0
const check = (ok, msg) => { console.log(ok ? 'PASS' : 'FAIL', msg); if (!ok) bad++ }
const errors = []

const newPage = async (opts = {}) => {
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'], ...opts })
  // the random interruptions have their own tests
  await ctx.addInitScript(() => { try { sessionStorage.setItem('rolled', '1'); sessionStorage.setItem('cena', '1'); sessionStorage.setItem('cookie', '1'); sessionStorage.setItem('bugs', '1') } catch { /* ignore */ } })
  // over a real network the hero video is still downloading long after the page is ready, so "network idle" would never come
  if (!/localhost/.test(base)) await ctx.route(/hero-reel[^/]*\.(mp4|webm)/, (r) => r.abort())
  const p = await ctx.newPage()
  p.on('pageerror', (e) => errors.push(e.message))
  await p.goto(url, { waitUntil: 'networkidle', timeout: 90000 })
  return { ctx, p }
}
const wait = (p, ms) => p.waitForTimeout(ms)
const seen = async (p, sel, ms = 6000) => { try { await p.locator(sel).first().waitFor({ state: 'attached', timeout: ms }); return true } catch { return false } }
const gone = async (p, sel, ms = 6000) => { try { await p.waitForFunction((s) => !document.querySelector(s), sel, { timeout: ms }); return true } catch { return false } }
const type = (p, s) => p.keyboard.type(s, { delay: 30 })
const win = (p) => p.locator('.sudo-win')
const openConsole = async (p) => { await p.locator('.sudo-live').waitFor({ state: 'attached' }); await p.evaluate(() => document.activeElement?.blur?.()); await type(p, 'sudo'); return seen(p, '.sudo-win', 5000) }
// this test runs far more than one balance covers (tests/tokens.mjs has the usage limit): a full tank before each line
const topUp = (p) => p.evaluate(() => dispatchEvent(new CustomEvent('portfolio:test-pace', { detail: 100 })))
const run = async (p, line) => { await topUp(p); await p.locator('#sudo-input').fill(line); await p.keyboard.press('Enter') }
const screenText = (p) => p.locator('.sudo-scroll').innerText()
const settled = async (p) => { await wait(p, 1150); return screenText(p) }
const lastOut = async (p) => (await p.locator('.sudo-scroll .sl').allInnerTexts()).join('\n')
/** What screen readers were told: every line arrives there whole, at once. */
const spoken = (p) => p.locator('.sudo-live').textContent()
const found = (p) => p.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('chaos-progress') ?? '{"found":{}}').found))
const counter = (p) => p.locator('.ach .btn').first().innerText().catch(() => '')
const mode = (p) => p.evaluate(() => document.documentElement.dataset.mode)
const shot = async (p, name) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/${name}.png` }) }
// (the console's code is fetched when the warning screens open: a test that types at once waits for it to arrive)
const toCrawl = async (p) => { await p.getByRole('button', { name: 'Enter Chaos' }).click(); await p.getByRole('button', { name: 'Proceed', exact: true }).click(); await seen(p, '.crawl'); await p.locator('.sudo-live').waitFor({ state: 'attached', timeout: 30000 }) }
/** Says yes to every question after the crawl, until the visitor is in. */
const walk = async (p) => {
  for (let i = 0; i < 12 && (await p.locator('.gate').count()); i++) {
    const q = await p.locator('.gate-card h2').innerText().catch(() => '')
    await p.locator(/final question/i.test(q) ? '.gate .gate-actions button:not(.chaos-btn)' : '.gate .gate-actions .chaos-btn').last().click().catch(() => {})
    await p.waitForTimeout(80)
  }
}
const finishCrawl = async (p) => { await p.evaluate(() => document.querySelector('.crawl-inner').dispatchEvent(new Event('animationend', { bubbles: true }))); await p.getByRole('button', { name: 'OK', exact: true }).click() }
const overlap = (p, a, c) => p.evaluate(([x, y]) => {
  const r = document.querySelector(x)?.getBoundingClientRect(), s = document.querySelector(y)?.getBoundingClientRect()
  return !!r && !!s && r.left < s.right && s.left < r.right && r.top < s.bottom && s.top < r.bottom
}, [a, c])
/** Is the middle of this element the thing a click would hit? */
const reachable = (loc) => loc.evaluate((e) => { const r = e.getBoundingClientRect(); const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!t && (e === t || e.contains(t)) })
const chaosPage = async (opts) => { const x = await newPage(opts); await enterChaos(x.p); await gone(x.p, '.sudo-reveal', 8000); await wait(x.p, 900); return x }
const section = async (name, fn) => {
  if (ONLY && !ONLY.includes(name)) return
  console.log(`--- ${name}`)
  try { await fn() } catch (e) { check(false, `${name} threw: ${e.message.split('\n')[0]}`) }
}

await section('where', async () => {
  const { ctx, p } = await newPage()
  // Calm downloads none of the console: not its code, and not its text
  const scripts = await p.evaluate(() => performance.getEntriesByType('resource').map((r) => r.name).filter((n) => /\.js(\?|$)/.test(n)))
  let carried = 0
  for (const s of scripts) if ((await (await p.request.get(s)).text()).includes('made of 8 bits')) carried++
  check(scripts.length > 0 && carried === 0, `Calm downloads none of the console's text (${scripts.length} scripts checked)`)
  await type(p, 'sudo')
  await wait(p, 900)
  check((await win(p).count()) === 0, 'Calm: typing sudo does nothing')
  await p.evaluate(() => document.querySelector('.peek')?.scrollIntoView())
  await type(p, 'sudo')
  await wait(p, 500)
  check((await win(p).count()) === 0, 'Calm teaser: still nothing')
  check(!/sudo/i.test(await p.locator('body').innerText()), 'Calm shows the word sudo nowhere')
  await p.getByRole('button', { name: 'Enter Chaos' }).click()
  check(await openConsole(p), 'first warning screen: typing sudo opens the console')
  check(await p.evaluate(() => document.activeElement?.id === 'sudo-input'), 'the input is focused at once')
  check((await p.locator('#sudo-input').inputValue()) === '', 'the "o" that opened it is not left in the input')
  check(/Permissions console\.|victim|back door|Connected|terminal|root shell|Session|Permissions desk/i.test(await settled(p)), 'a welcome line on the first open')
  check(await reachable(p.getByRole('button', { name: 'Proceed', exact: true })), 'the notice Proceed button stays clickable above the dim')
  await run(p, 'coffee')
  check(/lobby/.test(await settled(p)), 'a hidden word on the warning screens is answered, not run')
  await run(p, 'estop')
  check(/needs permission\. Try sudo\./.test(await settled(p)), 'plain estop gets the nudge')
  await run(p, 'sudo estop')
  await wait(p, 300)
  check(/victim is not in the sudoers file\. This incident will be reported\./.test(await spoken(p)), 'sudo estop before the unlock: refused in sudoers style')
  check(!/It will not be\. Probably\./.test(await spoken(p)), 'the aside has not arrived yet')
  await wait(p, 1700)
  check(/\(It will not be\. Probably\.\)/.test(await screenText(p)), 'and one second later: (It will not be. Probably.)')
  check((await win(p).count()) === 1, 'a refusal leaves the window open')
  await p.keyboard.press('Escape')
  await wait(p, 300)
  check((await win(p).count()) === 0 && (await p.locator('.gate').count()) === 1, 'Escape closes the console only; the warning screen stays')
  await openConsole(p)
  check(/sudoers/.test(await screenText(p)), 'reopening shows this visit history, not a new welcome')
  check((await p.locator('input[type=password]').count()) === 0, 'no password field anywhere')
  await ctx.close()
})

await section('plain', async () => {
  const cases = [
    ['coffee', '.coffee-brew, .coffee-flood', '.coffee-flood.root', 'coffee'],
    ['roll', 'html.rolling', '.rick-big', 'roll'],
    ['omae', '.clip', '.nani-storm', 'omae'],
    ['cat', '.clip', '.sc-ears', 'cat'],
    ['idris', '.summon', '.summon-root', 'idris'],
    ['cookie', '.cookie', '.cookie-storm', null],
  ]
  for (const [word, effect, rootOnly, ach] of cases) {
    const { ctx, p } = await chaosPage()
    await wait(p, 1500)
    await type(p, word)
    await wait(p, 1500)
    check((await p.locator(effect).count()) === 0 && (!ach || !(await found(p)).includes(ach)), `"${word}" typed on the page does nothing`)
    check(await p.waitForFunction(() => /without permission/.test(document.querySelector('.toast')?.textContent ?? ''), null, { timeout: 9000 }).then(() => true, () => false), `"${word}" typed on the page: the robot says it needs sudo`)
    await sayWord(p, word)
    check(await seen(p, effect), `plain "${word}" still works when the site runs it (command box, hint robot, Remix)`)
    await wait(p, word === 'coffee' ? 3200 : 700)
    check((await p.locator(rootOnly).count()) === 0, `plain "${word}" does not get the root version`)
    if (ach) check((await found(p)).includes(ach), `plain "${word}" still awards it`)
    await ctx.close()
  }
})

await section('nudge', async () => {
  const { ctx, p } = await chaosPage()
  await wait(p, 1500)
  const said = []
  await p.exposeFunction('heard', (t) => said.push(t))
  await p.evaluate(() => { let last = ''; new MutationObserver(() => { const t = document.querySelector('.toast span')?.textContent ?? ''; if (t !== last) { last = t; if (t) window.heard(t) } }).observe(document.body, { childList: true, subtree: true, characterData: true }) })
  const teach = () => said.filter((t) => /without permission/.test(t)).length
  await type(p, 'coffee'); await wait(p, 300); await type(p, 'coffee')
  await wait(p, 16000)
  check(teach() === 1, `typed twice in a row: said once (${teach()})`)
  await type(p, 'coffee')
  await wait(p, 14000)
  check(teach() === 2, `typed again later: said again, because the word still does nothing (${teach()})`)
  check((await p.locator('.coffee-brew, .coffee-flood').count()) === 0 && !(await found(p)).includes('coffee'), 'and no coffee at any point')
  // the owner's testing words are typed straight in, as before
  await type(p, 'bugtest')
  check(await seen(p, '.bugs', 3000), 'bugtest still works typed on the page')
  await type(p, 'votest')
  check(await seen(p, '.wish-card', 5000) && /TEST00/.test(await p.locator('.wish-code').innerText()), 'votest shows a sample voucher, marked as a test')
  check(/test only/i.test(await p.locator('.wish-card').innerText()) && (await p.evaluate(() => localStorage.getItem('chaos-wish'))) === null, 'stamped Test only, and nothing is stored')
  check(decodeURIComponent(await p.locator('.wish-claim').getAttribute('href')).includes('[TEST] Wish claim'), 'its email says it is a test')
  await p.keyboard.press('Escape')
  check(await gone(p, '.wish', 3000), 'and it closes')
  await type(p, 'remixtest')
  check(await seen(p, '.remix-statement', 4000), 'remixtest still works typed on the page')
  await ctx.close()
})

await section('words', async () => {
  const effects = {
    moon: ['html.all-visible'], roll: ['.rick.rick-big'], omae: ['.nani-storm', '.clip'], coffee: ['.coffee-flood.root'],
    cat: ['.clip', '.scout-dock .sc-ears'], idris: ['.summon.summon-root', '.summon-verified'], cookie: ['.cookie-storm', '.cookie'],
  }
  for (const [word, sels] of Object.entries(effects)) {
    for (const line of [word, `sudo ${word}`]) {
      const { ctx, p } = await chaosPage()
      await openConsole(p)
      await run(p, line)
      await wait(p, 120)
      const printed = (await spoken(p)).includes('exit 0')
      check(await gone(p, '.sudo-win', 3500), `"${line}": the window leaves by itself`)
      for (const sel of sels) check(await seen(p, sel, 9000), `"${line}" in the console: ${sel}`)
      if (word === 'roll') {
        await wait(p, 700)
        const off = await p.evaluate(() => [...document.querySelectorAll('.rick-dancer')].filter((e) => { const r = e.getBoundingClientRect(); const v = document.querySelector('.rick-box').getBoundingClientRect(); return r.left < 0 || r.right > innerWidth || (r.left < v.right && v.left < r.right && r.top < v.bottom && v.top < r.bottom) }).length)
        check((await p.locator('.rick-dancer').count()) === 2 && off === 0, `"${line}": both dancers are on screen, beside the video`)
      }
      check(printed, `"${line}" prints a one-line result first`)
      await ctx.close()
    }
  }
})

await section('console', async () => {
  const { ctx, p } = await chaosPage()
  await openConsole(p)
  await run(p, 'help')
  let t = await settled(p)
  check(/whoami/.test(t) && !/\b(coffee|omae|cookie|moon|cat|roll|estop)\b/i.test(await p.locator('.sudo-scroll .sl-man').allInnerTexts().then((a) => a.join('\n'))), 'help explains and names no secret')
  await run(p, 'whoami')
  t = await settled(p)
  check(/victim, 1 of 8 secrets found/.test(t) && /achievements: 1\/29/.test(t), 'whoami: secrets and the achievements counter')
  await run(p, 'ls')
  check(/estop/.test(await settled(p)), 'ls lists what has been found')
  // Tab
  const tried = []
  for (const stem of ['c', 'co', 'cof', 'ro', 'om', 'id', 'mo', 'ca', 'coo']) { await p.locator('#sudo-input').fill(stem); await p.keyboard.press('Tab'); tried.push(await p.locator('#sudo-input').inputValue()); if (!(await p.evaluate(() => document.activeElement?.id === 'sudo-input'))) await p.locator('#sudo-input').focus() }
  check(!tried.some((v) => ['coffee', 'cat', 'cookie', 'roll', 'omae', 'idris', 'moon'].includes(v)), `Tab completes no unfound word (${tried.join(',')})`)
  check(!/\b(coffee|cookie|omae|roll|moon)\b/.test(await p.locator('.sudo-scroll .sl-man').allInnerTexts().then((a) => a.join('\n'))), 'and lists none')
  await p.locator('#sudo-input').fill('est'); await p.keyboard.press('Tab')
  check((await p.locator('#sudo-input').inputValue()) === 'estop', 'Tab completes a found one')
  await p.locator('#sudo-input').fill('')
  await run(p, 'coffe')
  t = await settled(p)
  check(/bash: coffe: command not found/.test(t) && /coffe: so close the beans are crying\./.test(t), 'near miss: command not found, and the beans are crying')
  await run(p, 'rol')
  check(!/\broll\b/.test((await settled(p)).split('rol: command not found')[1] ?? 'roll'), 'a near miss never reveals the word')
  const cold = new Set()
  for (let i = 0; i < 10; i++) { await run(p, `zzqx${i}`); await wait(p, 40) }
  await wait(p, 1100)
  const lines = await p.locator('.sudo-scroll .sl').allInnerTexts()
  lines.forEach((l, i) => { if (/zzqx\d: command not found/.test(l)) cold.add(lines[i + 1]) })
  check(cold.size === 10, `ten wrong words, ten different replies (${cold.size})`)
  await p.keyboard.press('ArrowUp')
  check((await p.locator('#sudo-input').inputValue()) === 'zzqx9', 'up arrow brings back the last command')
  await p.keyboard.press('ArrowUp'); await p.keyboard.press('ArrowDown'); await p.keyboard.press('ArrowDown')
  check((await p.locator('#sudo-input').inputValue()) === '', 'down arrow returns to an empty line')
  await run(p, 'whoami'); await run(p, 'sudo !!')
  t = await settled(p)
  check(/victim@idris\.portfolio:~\$ whoami[\s\S]*victim, 1 of 8/.test(t.split('sudo !!').pop() ?? ''), '"sudo !!" repeats the last command, with a robot line')
  check((await p.locator('.sudo-scroll .sl').count()) <= 50, 'the scrollback keeps 50 lines')
  await run(p, 'sudo -l')
  await wait(p, 300)
  t = await screenText(p)
  check(/SUDO\(1\)\s+Chaos Programmer's Manual/.test(t) && /NAME/.test(t) && /SYNOPSIS/.test(t) && /victim \(sudoers\)/.test(t) && /SEE ALSO/.test(t) && /\(\?\?\)\(1\)/.test(t), 'sudo -l shows the manual')
  check(!/\b(coffee|omae|cookie)\(1\)/.test(t), 'the manual names no unfound word under SEE ALSO')
  await shot(p, 'man-page')
  const sizes = await p.evaluate(() => [...document.querySelectorAll('.sudo-win *')].filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())).map((e) => parseFloat(getComputedStyle(e).fontSize)))
  check(sizes.length > 10 && Math.min(...sizes) >= 16, `console text is at least 16 px (${Math.min(...sizes)})`)
  check(await p.evaluate(() => [...document.querySelectorAll('.sudo-win *')].filter((e) => e.scrollHeight > e.clientHeight + 2 && /auto|scroll/.test(getComputedStyle(e).overflowY)).length === 1), 'one scroll pane')
  check((await p.locator('.sudo-live[aria-live=polite]').innerText({ timeout: 500 }).catch(() => '') ).includes('SEE ALSO') || (await p.locator('.sudo-live').textContent()).includes('SEE ALSO'), 'what the console prints is announced to screen readers')
  check((await p.locator('input[type=password]').count()) === 0 && (await p.locator('.sudo-win input').count()) === 1, 'one ordinary text input, no password field')
  const attrs = await p.locator('#sudo-input').evaluate((e) => [e.type, e.getAttribute('autocomplete'), e.getAttribute('autocapitalize'), e.getAttribute('spellcheck')])
  check(JSON.stringify(attrs) === JSON.stringify(['text', 'off', 'off', 'false']), `input attributes (${attrs})`)
  const xb = await p.locator('.sudo-x').boundingBox()
  check(xb.width >= 44 && xb.height >= 44, 'the close button is 44 px')
  // the page behind ignores clicks; Restore order stays on top
  check(await reachable(p.getByRole('button', { name: 'Restore order' })), 'Restore order is not covered or dimmed')
  const cv = p.locator('a[download]').first()
  check(!(await reachable(cv)), 'the page behind ignores clicks while the console is open')
  await p.mouse.click(20, 500)
  check((await win(p).count()) === 1, 'clicking the dim does nothing')
  // typing with focus elsewhere must not reach the page
  await p.locator('.sudo-x').focus()
  await sayWord(p, 'idris')
  await wait(p, 500)
  check((await p.locator('.summon').count()) === 0, 'the page word buffer is paused while the console is open')
  // drag, and the position resets
  await wait(p, 450)
  const before = await win(p).boundingBox()
  await p.mouse.move(before.x + before.width / 2, before.y + 22); await p.mouse.down(); await p.mouse.move(before.x + before.width / 2 + 220, before.y + 90, { steps: 8 }); await p.mouse.up()
  const moved = await win(p).boundingBox()
  check(Math.abs(moved.x - before.x - 220) < 6, 'the window drags by its title bar')
  await shot(p, 'console')
  await run(p, 'clear')
  await wait(p, 200)
  check((await p.locator('.sudo-scroll .sl').count()) === 0, 'clear empties the scrollback')
  await run(p, 'exit')
  check(await gone(p, '.sudo-win', 2000), 'exit closes the window')
  check(await seen(p, '.toast', 3000), 'with a robot line')
  await openConsole(p)
  await wait(p, 450)
  const reset = await win(p).boundingBox()
  check(Math.abs(reset.x - before.x) < 3 && Math.abs(reset.y - before.y) < 3, 'position resets on each open')
  check(Math.abs(reset.y - 900 * 0.12) < 6 && Math.abs(reset.width - 640) < 3 && reset.height <= 900 * 0.6 + 1, `12vh from the top, about as wide as Work to the language button, at most 60vh (${Math.round(reset.y)}, ${Math.round(reset.width)}, ${Math.round(reset.height)})`)
  await p.keyboard.press('Escape')
  await wait(p, 300)
  check((await mode(p)) === 'chaos', 'Escape closes the console without leaving Chaos')
  await ctx.close()
})

await section('bubble', async () => {
  for (const [w, h] of [[1280, 720], [1440, 900], [1024, 640]]) {
    const { ctx, p } = await chaosPage({ viewport: { width: w, height: h } })
    await openConsole(p)
    for (let i = 0; i < 20; i++) await run(p, 'help')
    await p.evaluate(() => dispatchEvent(new CustomEvent('portfolio:say', { detail: { text: 'There is a word that makes me take you seriously. It is not please. And here is a long tail on it.', ms: 6000 } })))
    await wait(p, 600)
    check((await p.locator('.toast').count()) === 1 && !(await overlap(p, '.toast', '.sudo-win')), `${w}x${h}: the robot bubble does not overlap the window`)
    check(!(await overlap(p, '.sudo-win', '.site-header .chaos-btn')), `${w}x${h}: the window does not cover Restore order`)
    await ctx.close()
  }
})

await section('estop', async () => {
  const { ctx, p } = await newPage()
  await toCrawl(p)
  check(!/sudo/i.test(await p.locator('.crawl').innerText()), 'no hint in the crawl before the unlock')
  await openConsole(p)
  await run(p, 'sudo estop')
  await wait(p, 600)
  check(/sudoers/.test(await screenText(p)) && (await p.locator('.gate .crawl').count()) === 1, 'refused during the crawl before the unlock')
  await p.keyboard.press('Escape')
  await finishCrawl(p)
  await wait(p, 2500)
  check((await p.locator('.sudo-reveal').count()) === 0 && (await p.locator('.gate-card').count()) === 1, 'Proceed at the end of the crawl: no window over the first question')
  check((await found(p)).includes('survived-crawl'), '"Survived the crawl" is unlocked')
  await walk(p)
  check((await p.locator('.sudo-reveal').count()) === 0, 'nothing while the entry banner is still up')
  check(await seen(p, '.sudo-reveal', 9000) && (await p.locator('.intro').count()) === 0, 'once inside, after the banner, the window arrives')
  check((await p.locator('.sudo-reveal input, .sudo-reveal textarea, .sudo-reveal [contenteditable]').count()) === 0, 'it has no input of any kind')
  await p.keyboard.press('Enter')
  await wait(p, 3400)
  check(await p.locator('.sr-stamp').isVisible(), 'the ACCESS GRANTED stamp slams on (an early Enter closed nothing)')
  await wait(p, 1500)
  const rv = await p.locator('.sudo-reveal').innerText()
  check(['sudo estop', 'Checking credentials...', 'survived 1 (one) warning crawl', 'added to the sudoers file', 'has NOT been reported', 'I am a robot, not a cop', 'Survived the crawl'].every((x) => rv.includes(x)), 'every line, the robot and the achievement toast')
  const okb = p.locator('.sr-ok')
  const box = await okb.boundingBox()
  check(await okb.isVisible() && box.height >= 44 && (await reachable(okb)), 'an OK button, full size')
  check(await okb.evaluate((e) => e === document.activeElement), 'which has focus once everything is on screen')
  await shot(p, 'reveal')
  await wait(p, 9000)
  check((await p.locator('.sudo-reveal').count()) === 1, 'it stays for as long as it takes to read (14 s and still there)')
  await p.mouse.click(30, 450)
  await wait(p, 600)
  check((await p.locator('.sudo-reveal').count()) === 1, 'a click outside it does not close it')
  check(await reachable(p.getByRole('button', { name: 'Restore order' })), 'Restore order stays usable above it')
  await okb.click()
  check(await gone(p, '.sudo-reveal', 1500), 'OK closes it')
  await wait(p, 1500)
  check((await p.locator('.sudo-reveal').count()) === 0 && (await mode(p)) === 'chaos', 'and it does not come back; Chaos carries on')
  // come back
  await p.keyboard.press('Escape')
  await toCrawl(p)
  await wait(p, 700)
  check(/Seen this before\? Type sudo estop\./.test(await p.locator('.crawl').innerText()), 'the next crawl opens with the hint')
  check((await p.locator('.crawl-inner > :first-child').innerText()).includes('sudo estop'), 'as its first line')
  // typed straight on the page: no Enter needed, and it goes straight in, with nothing to answer
  await type(p, 'sudo estop')
  check(await gone(p, '.gate', 5000) && (await mode(p)) === 'chaos', '"sudo estop" on the crawl lands on the site')
  check((await p.locator('.gate-card').count()) === 0, 'without a single question')
  check(await p.waitForFunction(() => /E-STOP engaged\. All warnings halted\. I was not done\./.test(document.querySelector('.toast')?.textContent ?? ''), null, { timeout: 15000 }).then(() => true, () => false), 'the robot says so once the visitor is in')
  await wait(p, 1500)
  check((await p.locator('.sudo-reveal').count()) === 0, 'no second reveal')
  await ctx.close()
  const unlockedPage = async () => { const x = await newPage(); await x.p.evaluate(() => localStorage.setItem('chaos-sudo', JSON.stringify({ estop: true, used: 0, words: [] }))); await toCrawl(x.p); return x }
  for (const spelling of ['sudo_estop', 'sudo-estop']) {
    const x = await unlockedPage()
    await type(x.p, spelling)
    check(await gone(x.p, '.gate', 5000) && (await mode(x.p)) === 'chaos', `"${spelling}" typed on the page works too`)
    await x.ctx.close()
  }
  // part way through the questions
  const q = await unlockedPage()
  await finishCrawl(q.p)
  for (let i = 0; i < 2; i++) { await q.p.locator('.gate .gate-actions .chaos-btn').last().click(); await wait(q.p, 250) }
  check((await q.p.locator('.gate-card h2').count()) === 1, 'two questions in')
  await openConsole(q.p); await run(q.p, 'sudo estop')
  check(await gone(q.p, '.gate', 5000) && (await mode(q.p)) === 'chaos', '"sudo estop" during the questions lands on the site')
  check((await found(q.p)).includes('survived-crawl'), 'with "Survived the crawl" counted')
  await q.ctx.close()
  const y = await unlockedPage()
  await type(y.p, 'estop')
  await wait(y.p, 400)
  check(/needs permission/.test(await y.p.locator('.gate').innerText()) && (await y.p.locator('.gate .crawl').count()) === 1, 'plain "estop" on the page: only the nudge')
  await openConsole(y.p)
  await run(y.p, 'estop'); await wait(y.p, 1600)
  check((await y.p.locator('.gate .crawl').count()) === 1, 'plain "estop" in the console skips nothing')
  await y.p.evaluate(() => dispatchEvent(new CustomEvent('portfolio:estop')))
  await wait(y.p, 600)
  check((await y.p.locator('.gate .crawl').count()) === 1, 'a line in the browser tools skips nothing')
  await run(y.p, 'sudo estop')
  check(await gone(y.p, '.gate', 4000) && (await mode(y.p)) === 'chaos', '"sudo estop" in the console lands on the site')
  await y.ctx.close()
})

await section('proceed-open', async () => {
  const { ctx, p } = await newPage()
  await p.evaluate(() => localStorage.setItem('chaos-sudo', JSON.stringify({ estop: true, used: 0, words: [] })))
  await toCrawl(p)
  await p.evaluate(() => document.querySelector('.crawl-inner').dispatchEvent(new Event('animationend', { bubbles: true })))
  await openConsole(p)
  const ok = p.getByRole('button', { name: 'OK', exact: true })
  check(await reachable(ok), 'the button at the end of the crawl stays above the dim')
  await ok.click()
  check(await gone(p, '.sudo-win', 2000), 'pressing it with the console open: the console leaves with the crawl')
  check((await p.locator('.gate-card').count()) === 1, 'and the questions begin')
  await ctx.close()
})

await section('reveal-window', async () => {
  const { ctx, p } = await newPage()
  await toCrawl(p)
  await finishCrawl(p)
  await walk(p)
  check(await seen(p, '.sudo-reveal', 12000), 'the window arrives inside')
  await p.getByRole('button', { name: 'Restore order' }).click()
  await wait(p, 1800)
  check((await mode(p)) === 'calm' && (await p.locator('.sudo-reveal').count()) === 0, 'leaving without pressing OK: it goes with Chaos')
  await p.reload({ waitUntil: 'load' })
  await enterChaos(p).catch(() => {}) // the helper closes the window with Escape if it is due
  check((await p.evaluate(() => JSON.parse(localStorage.getItem('chaos-sudo')).reveal)) === false, 'it came back on the next visit, and Escape closed it')
  await ctx.close()
  const y = await newPage()
  await toCrawl(y.p)
  await finishCrawl(y.p)
  await y.p.reload({ waitUntil: 'load' }) // the tab was shut on the first question
  await y.p.getByRole('button', { name: 'Enter Chaos' }).click(); await y.p.getByRole('button', { name: 'Proceed', exact: true }).click()
  await finishCrawl(y.p)
  await walk(y.p)
  check(await seen(y.p, '.sudo-reveal', 12000), 'shut during the questions: it is still told on the way in next time')
  await y.p.keyboard.press('Escape')
  check(await gone(y.p, '.sudo-reveal', 1500) && (await mode(y.p)) === 'chaos', 'Escape closes only the window')
  await y.ctx.close()
})

await section('achievements', async () => {
  const { ctx, p } = await chaosPage()
  for (let i = 0; i < 3; i++) {
    await openConsole(p); await run(p, 'make me a sandwich'); await wait(p, 2900)
    if (i === 0) {
      check(/Here is a sandwich\. It is made of 8 bits\./.test(await screenText(p)) && (await p.locator('.sudo-sandwich').count()) === 1, 'the sandwich arrives')
      check((await found(p)).includes('snack'), '"Snack time"')
      await shot(p, 'sandwich')
    }
    await run(p, 'clear'); await p.keyboard.press('Escape'); await wait(p, 300)
  }
  check((await found(p)).includes('root'), '"Root access" after three successful sudo commands')
  await p.evaluate(() => localStorage.setItem('chaos-sudo', JSON.stringify({ estop: true, used: 9, words: ['moon', 'roll', 'omae', 'coffee', 'cat', 'cookie'] })))
  await p.reload({ waitUntil: 'networkidle' }); await enterChaos(p); await wait(p, 900)
  check(!(await found(p)).includes('sudomaster'), 'six of seven words is not Sudo master')
  await openConsole(p); await run(p, 'sudo idris'); await wait(p, 2500)
  check((await found(p)).includes('sudomaster'), '"Sudo master" with the last one')
  await ctx.close()
})

await section('wipe', async () => {
  const spy = () => {
    window.__wiped = []
    for (const k of ['removeItem', 'clear']) { const f = Storage.prototype[k]; Storage.prototype[k] = function (...a) { window.__wiped.push(`${k} ${a.join(',')}`); return f.apply(this, a) } }
    const d = indexedDB.deleteDatabase.bind(indexedDB); indexedDB.deleteDatabase = (n) => { window.__wiped.push(`deleteDatabase ${n}`); return d(n) }
  }
  for (const [label, opts] of [['desktop', {}], ['small desktop', { viewport: { width: 900, height: 600 } }]]) {
    const { ctx, p } = await chaosPage(opts)
    await p.evaluate(() => { localStorage.setItem('keep-me', 'yes'); sessionStorage.setItem('keep-me', 'yes') })
    await p.evaluate(spy)
    const before = await p.evaluate(() => ({ local: Object.keys(localStorage).sort(), cookie: document.cookie, y: scrollY }))
    // the live site's own Google Analytics page views are allowed; nothing else is, and they must not carry anything about the console
    const ga = (u) => /^https:\/\/(www\.google-analytics\.com|www\.googletagmanager\.com|[a-z0-9-]+\.analytics\.google\.com)\//.test(u)
    const reqs = []; p.on('request', (r) => {
      const sent = decodeURIComponent(r.url()) + (r.postData() ?? '')
      if (ga(r.url())) { if (/sudo|rm -rf|rootkit|chaos.progress/i.test(sent)) reqs.push(`analytics carried console data: ${r.url()}`); return }
      if (r.method() !== 'GET' || !['image', 'media', 'font', 'script', 'stylesheet'].includes(r.resourceType())) reqs.push(`${r.method()} ${r.url()}`)
    })
    await openConsole(p)
    await run(p, 'sudo rm -rf /')
    const t0 = Date.now()
    check(await gone(p, '.sudo-win', 1500) && (await seen(p, '.wipe', 1500)), `${label}: the console closes and the pretend wipe takes over`)
    const cancel = p.getByRole('button', { name: 'CANCEL' })
    const cb = await cancel.boundingBox()
    check(cb.height >= 44 && cb.width >= 44 && (await reachable(cancel)), `${label}: a big CANCEL, on the page`)
    check(await p.evaluate(() => document.activeElement?.classList.contains('wipe-cancel')), `${label}: CANCEL has keyboard focus`)
    await wait(p, 2200)
    check(/free time/.test(await p.locator('.wipe').innerText()) && /just kidding/.test(await p.locator('.wipe').innerText()), `${label}: the silly list`)
    await shot(p, label === 'desktop' ? 'wipe-countdown' : 'wipe-countdown-small')
    await wait(p, Math.max(0, 4000 - (Date.now() - t0)))
    check(await p.evaluate(() => document.documentElement.classList.contains('all-visible')), `${label}: the page falls`)
    check(await reachable(cancel), `${label}: CANCEL is still there while it falls`)
    check(await reachable(p.getByRole('button', { name: 'Restore order' })), `${label}: Restore order stays put`)
    await shot(p, label === 'desktop' ? 'wipe-falling' : 'wipe-falling-small')
    check(await gone(p, '.wipe', 4000), `${label}: the show ends`)
    check(Date.now() - t0 < 7000, `${label}: all back within about 6 s (${Date.now() - t0} ms)`)
    check(await p.waitForFunction(() => !document.documentElement.classList.contains('all-visible'), null, { timeout: 2000 }).then(() => true).catch(() => false), `${label}: every piece is put back`)
    await wait(p, 600)
    const left = await p.evaluate(() => [...document.querySelectorAll('main *, footer *')].filter((e) => /translate\(.*rotate\(/.test(e.style.transform)).length)
    check(left === 0 && (await p.evaluate(() => document.body.style.overflow)) !== 'hidden', `${label}: nothing is left lying about, and the page scrolls`)
    for (const sel of ['#pid', '#about .about-p', 'a[download]', '#contact a[href^="mailto"]']) {
      await p.locator('.toast-x').click({ timeout: 300 }).catch(() => {})
      const el = p.locator(sel).first()
      await el.evaluate((e) => e.scrollIntoView({ behavior: 'instant', block: 'center' })); await wait(p, 700)
      check(await reachable(el), `${label}: ${sel} is reachable again`)
    }
    const after = await p.evaluate(() => ({ local: Object.keys(localStorage).sort(), cookie: document.cookie, wiped: window.__wiped, keep: [localStorage.getItem('keep-me'), sessionStorage.getItem('keep-me')] }))
    check(after.wiped.length === 0 && after.keep.join() === 'yes,yes' && before.local.every((k) => after.local.includes(k)), `${label}: no storage is cleared or removed (${after.wiped.join('; ')})`)
    check(reqs.length === 0, `${label}: nothing is sent or fetched but pictures and the like (${reqs.slice(0, 3).join(' ')})`)
    check((await found(p)).includes('rootkit'), `${label}: "Rootkit, but friendly"`)
    await ctx.close()
  }
  for (const [label, wait1, how] of [['during the countdown', 1500, 'click'], ['during the fall', 3700, 'click'], ['by keyboard', 1500, 'Enter'], ['by Escape', 2000, 'Escape']]) {
    const { ctx, p } = await chaosPage()
    await openConsole(p); await run(p, 'rm -rf *'); await seen(p, '.wipe', 2000)
    await wait(p, wait1)
    if (how === 'click') await p.getByRole('button', { name: 'CANCEL' }).click()
    else await p.keyboard.press(how)
    check(await gone(p, '.wipe', 700), `cancel ${label}: it really cancels`)
    await wait(p, 4500)
    check((await mode(p)) === 'chaos' && !(await p.evaluate(() => document.documentElement.classList.contains('all-visible'))), `cancel ${label}: nothing falls afterwards, and Chaos is still on`)
    await ctx.close()
  }
  const m = await chaosPage()
  await openConsole(m.p); await run(m.p, 'rm -rf /'); await wait(m.p, 3600)
  await m.p.locator('.moon').click()
  await wait(m.p, 4500)
  check((await m.p.locator('.pile-note').count()) === 0 && !(await m.p.evaluate(() => document.documentElement.classList.contains('all-visible'))), 'the Moon pressed during the wipe does not start a second collapse')
  await m.p.locator('.moon').click()
  await wait(m.p, 700)
  await openConsole(m.p); await run(m.p, 'rm -rf /')
  await wait(m.p, 500)
  check(/waits its turn/.test(await spoken(m.p)) && (await m.p.locator('.wipe').count()) === 0, 'and while the Moon has the page falling, the wipe waits its turn')
  await m.ctx.close()
  const x = await chaosPage()
  await openConsole(x.p); await run(x.p, 'rm -rf /'); await wait(x.p, 3600)
  await x.p.getByRole('button', { name: 'Restore order' }).click()
  await wait(x.p, 2500)
  check((await mode(x.p)) === 'calm' && !(await x.p.evaluate(() => document.documentElement.classList.contains('all-visible'))) && (await x.p.evaluate(() => document.body.style.overflow)) !== 'hidden', 'Restore order in the middle of the fall puts everything back')
  await x.ctx.close()
})

await section('reduced', async () => {
  const { ctx, p } = await newPage({ reducedMotion: 'reduce' })
  await toCrawl(p)
  await p.getByRole('button', { name: 'OK', exact: true }).click()
  await walk(p)
  await seen(p, '.sr-stack', 12000)
  await wait(p, 4800)
  check((await p.locator('.sr-confetti').count()) === 0 && (await p.locator('.sr-stack.slam').count()) === 0, 'reduced motion: no confetti, no shake')
  await p.locator('.sr-ok').click()
  check(await gone(p, '.sudo-reveal', 1500), 'and OK closes it')
  await ctx.close()
  const x = await newPage({ reducedMotion: 'reduce' })
  await x.p.evaluate(() => localStorage.setItem('chaos-sudo', JSON.stringify({ estop: true, used: 0, words: [] })))
  await x.p.getByRole('button', { name: 'Enter Chaos' }).click(); await x.p.getByRole('button', { name: 'Proceed', exact: true }).click()
  await openConsole(x.p)
  check((await x.p.locator('.sudo-win').evaluate((e) => getComputedStyle(e).animationName)) === 'sudo-fade', 'reduced motion: the window fades in')
  await run(x.p, 'zzz')
  check((await x.p.locator('.sudo-frame').evaluate((e) => getComputedStyle(e).animationName)) === 'none', 'reduced motion: no shake on a wrong word')
  await x.p.keyboard.press('Escape')
  await x.p.getByRole('button', { name: 'OK', exact: true }).click()
  for (let i = 0; i < 9 && (await x.p.locator('.gate').count()); i++) { const q = await x.p.locator('.gate-card h2').innerText(); await x.p.locator(/final question/i.test(q) ? '.gate .gate-actions button:not(.chaos-btn)' : '.gate .gate-actions .chaos-btn').last().click(); await wait(x.p, 80) }
  await wait(x.p, 1500)
  await openConsole(x.p); await run(x.p, 'rm -rf /')
  await wait(x.p, 4000)
  check((await x.p.locator('.wipe').count()) === 1 && !(await x.p.evaluate(() => document.documentElement.classList.contains('all-visible'))), 'reduced motion: the wipe is words only, nothing falls')
  check(await gone(x.p, '.wipe', 3500), 'and it ends')
  await x.ctx.close()
})

await section('savecode', async () => {
  const a = await chaosPage()
  await a.p.locator('.hb-btn').click(); await a.p.getByRole('button', { name: 'Save progress' }).click()
  const code = await a.p.getByLabel('Your save code').inputValue()
  await a.ctx.close()
  const { ctx, p } = await newPage()
  await p.keyboard.type('chaos', { delay: 40 }) // the owner's way in: no crawl, so nothing is earned on the way
  await wait(p, 2500)
  check(!(await found(p)).includes('survived-crawl'), 'a fresh browser has not survived anything')
  await p.locator('.hb-btn').click(); await p.getByRole('button', { name: 'Restore progress' }).click()
  await p.getByLabel('Paste a save code').fill(code); await p.getByRole('button', { name: 'Restore', exact: true }).click()
  await wait(p, 500)
  await p.getByRole('button', { name: 'Restore order' }).click(); await wait(p, 1500)
  await toCrawl(p)
  await wait(p, 700)
  check(/Type sudo estop/.test(await p.locator('.crawl').innerText()), 'restoring a save code brings the estop unlock (hint)')
  await type(p, 'sudo estop')
  check(await gone(p, '.gate', 5000), 'and sudo estop works')
  await ctx.close()
})

await section('narrow', async () => {
  const { ctx, p } = await chaosPage({ viewport: { width: 390, height: 700 } }) // a narrow window on a computer
  await openConsole(p); await run(p, 'sudo -l'); await wait(p, 400)
  const m = await p.evaluate(() => ({ min: Math.min(...[...document.querySelectorAll('.sudo-win *')].filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())).map((e) => parseFloat(getComputedStyle(e).fontSize))), over: document.querySelector('.sudo-scroll').scrollWidth - document.querySelector('.sudo-scroll').clientWidth, w: document.querySelector('.sudo-win').getBoundingClientRect() }))
  check(m.min >= 14, `390 px wide: text at least 14 px (${m.min})`)
  check(m.over <= 1 && m.w.left >= 0 && m.w.right <= 390, '390 px wide: nothing runs off sideways')
  await shot(p, 'narrow-man')
  await ctx.close()
})

await section('ja', async () => {
  const { ctx, p } = await newPage()
  await p.goto(url + '&lang=ja', { waitUntil: 'networkidle' })
  await p.getByRole('button', { name: 'カオスに入る' }).click()
  await openConsole(p); await run(p, 'sudo -l'); await wait(p, 400)
  check(/カオス・プログラマーズ・マニュアル/.test(await screenText(p)), 'Japanese: the manual is in Japanese')
  await shot(p, 'man-ja')
  await ctx.close()
})

await section('tablet', async () => {
  const { ctx, p } = await newPage({ ...devices['iPad (gen 7)'], permissions: [] })
  await p.getByRole('button', { name: 'Enter Chaos' }).tap()
  await p.locator('.sudo-live').waitFor({ state: 'attached' }) // the console's code has arrived
  await type(p, 'sudo')
  check(await seen(p, '.sudo-win', 4000), 'a tablet with a keyboard that types sudo gets the console')
  await ctx.close()
})

await section('phone', async () => {
  for (const name of ['iPhone 13', 'Pixel 7']) {
    const { ctx, p } = await newPage({ ...devices[name], permissions: [] })
    await p.getByRole('button', { name: 'Enter Chaos' }).tap()
    await type(p, 'sudo')
    await wait(p, 700)
    check((await win(p).count()) === 0, `${name}: "sudo" does nothing on the warning screen`)
    await p.getByRole('button', { name: 'Proceed', exact: true }).tap()
    await p.evaluate(() => document.querySelector('.crawl-inner').dispatchEvent(new Event('animationend', { bubbles: true })))
    check(!/sudo/i.test(await p.locator('.gate').innerText()), `${name}: the crawl never says sudo`)
    await p.getByRole('button', { name: 'OK', exact: true }).tap()
    await wait(p, 1500)
    check((await p.locator('.sudo-reveal').count()) === 0, `${name}: no reveal`)
    for (let i = 0; i < 9 && (await p.locator('.gate').count()); i++) { const q = await p.locator('.gate-card h2').innerText(); await p.locator(/final question/i.test(q) ? '.gate .gate-actions button:not(.chaos-btn)' : '.gate .gate-actions .chaos-btn').last().tap(); await wait(p, 120) }
    await wait(p, 2000)
    await type(p, 'sudo')
    await wait(p, 600)
    check((await win(p).count()) === 0, `${name}: "sudo" does nothing in Chaos`)
    await p.locator('.corner-fab').tap(); await wait(p, 400)
    await p.locator('.cmd-chips .chip', { hasText: 'coffee' }).tap()
    check(await seen(p, '.coffee-brew, .coffee-flood'), `${name}: the hidden words work from the command box, as before`)
    await wait(p, 14000)
    await p.locator('.corner-fab').tap()
    await p.locator('.ach .btn').first().tap()
    check(/1\/23/.test(await counter(p)), `${name}: the counter is x/23, as before (${await counter(p)})`)
    check(!/sudo/i.test(await p.evaluate(() => document.body.innerText)), `${name}: no sudo text anywhere on the screen`)
    check((await p.locator('.cmd-chips button').allInnerTexts()).join() === 'cat,idris,coffee,cookie,roll', `${name}: the command box chips are unchanged`)
    check(!(await found(p)).includes('survived-crawl'), `${name}: no new achievement`)
    await shot(p, `phone-${name.replace(/\W+/g, '-')}`)
    await ctx.close()
  }
})

check(errors.length === 0, `no page errors (${[...new Set(errors)].join(' | ')})`)
console.log(bad ? `${bad} FAILED` : 'ALL PASSED')
await b.close()
process.exit(bad ? 1 : 0)
