// The sudo console's usage limit, end to end: the meter, what earns and what does not, warnings, effects stopped half way, the empty
// tank, a day's refill, the quiet built-ins, the console over every takeover (docked, the clock paused), the kill commands, and a phone,
// where none of it exists. Needs a test build (npm run build:e2e): it sets the balance through a hook the published site does not have.
// Usage: node tests/tokens.mjs [url]   (SHOTS=dir for screenshots, ONLY=name,name)
import { chromium, devices } from '@playwright/test'
import { mkdirSync, readFileSync } from 'node:fs'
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

const wait = (p, ms) => p.waitForTimeout(ms)
const seen = async (p, sel, ms = 8000) => { try { await p.locator(sel).first().waitFor({ state: 'attached', timeout: ms }); return true } catch { return false } }
const gone = async (p, sel, ms = 8000) => { try { await p.waitForFunction((s) => !document.querySelector(s), sel, { timeout: ms }); return true } catch { return false } }
const until = async (p, fn, arg, ms = 8000) => { try { await p.waitForFunction(fn, arg, { timeout: ms }); return true } catch { return false } }
const type = (p, s) => p.keyboard.type(s, { delay: 25 })
const shot = async (p, name) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/${name}.png` }) }

const newPage = async (opts = {}, init = null, arg = null) => {
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, ...opts })
  // the random interruptions are started by the test when it wants them
  await ctx.addInitScript(() => { try { for (const k of ['rolled', 'cena', 'cookie', 'bugs']) sessionStorage.setItem(k, '1') } catch { /* ignore */ } })
  if (init) await ctx.addInitScript(init, arg)
  const p = await ctx.newPage()
  p.on('pageerror', (e) => errors.push(e.message))
  await p.goto(url, { waitUntil: 'networkidle', timeout: 90000 })
  return { ctx, p }
}
const chaosPage = async (opts, init, arg) => { const x = await newPage(opts, init, arg); await enterChaos(x.p); await gone(x.p, '.sudo-reveal'); await wait(x.p, 900); return x }

const balance = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('chaos-progress') ?? '{}').pace?.b ?? null)
const setBalance = (p, n) => p.evaluate((v) => dispatchEvent(new CustomEvent('portfolio:test-pace', { detail: v })), n)
const found = (p) => p.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('chaos-progress') ?? '{"found":{}}').found))
const win = (p) => p.locator('.sudo-win')
const openConsole = async (p) => {
  await p.locator('.sudo-live').waitFor({ state: 'attached' })
  await p.evaluate(() => document.activeElement?.blur?.())
  await type(p, 'sudo')
  const ok = await seen(p, '.sudo-layer:not(.leaving) .sudo-win', 5000)
  await wait(p, 350)
  return ok
}
const enter = async (p, line) => { await p.locator('#sudo-input').fill(line); await p.keyboard.press('Enter') }
const screen = (p) => p.locator('.sudo-scroll').innerText()
const spoken = (p) => p.locator('.sudo-live').textContent()
const count = (text, needle) => text.split(needle).length - 1
const meter = (p) => p.locator('.sudo-use [role="progressbar"]').evaluate((e) => ({ now: Number(e.getAttribute('aria-valuenow')), min: e.getAttribute('aria-valuemin'), max: e.getAttribute('aria-valuemax'), label: e.getAttribute('aria-label'), text: e.closest('.sudo-use').innerText }))
const closeConsole = async (p) => { await p.locator('.sudo-x').click(); return gone(p, '.sudo-win', 3000) }
/** Starts one of the random takeovers now (test builds only). */
const takeover = (p, kind) => p.evaluate((k) => dispatchEvent(new CustomEvent('portfolio:repeat-event', { detail: k })), kind)
/** Anything left of an effect: its overlay, a video or sound still going, a page that cannot be scrolled or clicked. */
const leftovers = (p) => p.evaluate(() => {
  const out = []
  for (const s of ['.rick', '.cena', '.clip', '.omae', '.summon', '.coffee-flood', '.coffee-brew', '.wipe', '.pile-note', '.wait-note', '.cookie-storm', '.gulp', '.blank-site']) if (document.querySelector(s)) out.push(s)
  for (const v of document.querySelectorAll('video, audio')) if (!v.paused && !v.muted && !v.closest('.reel, .hero, .peek')) out.push(`playing ${v.className || v.currentSrc}`)
  for (const c of ['shake', 'rolling', 'coffee-steam', 'vibrate', 'all-visible']) if (document.documentElement.classList.contains(c)) out.push(`html.${c}`)
  if (getComputedStyle(document.body).overflow === 'hidden' || getComputedStyle(document.documentElement).overflow === 'hidden') out.push('scroll locked')
  // the Moon's physics and the barrel roll move pieces of the page: nothing may be left moved
  const moved = [...document.querySelectorAll('main h1, main h2')].filter((e) => { const t = getComputedStyle(e).transform; return t !== 'none' && !/^matrix\(1, 0, 0, 1, 0, 0\)$/.test(t) })
  if (moved.length) out.push(`${moved.length} headings moved`)
  return out
})
const usable = async (p) => {
  const link = p.locator('.site-header nav a').first()
  return link.evaluate((e) => { const r = e.getBoundingClientRect(); const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!t && (t === e || e.contains(t)) })
}
/** How much of the takeover's picture the docked console leaves in view, and whether it touches a close button, the countdown or Restore order. */
const docking = (p, focus) => p.evaluate((sel) => {
  const w = document.querySelector('.sudo-win').getBoundingClientRect()
  const area = (a, c) => Math.max(0, Math.min(a.right, c.right) - Math.max(a.left, c.left)) * Math.max(0, Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top))
  const boxes = (s) => [...document.querySelectorAll(s)].map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0 && r.height > 0)
  const f = boxes(sel)
  const all = f.reduce((n, r) => n + r.width * r.height, 0)
  const hidden = f.reduce((n, r) => n + area(w, r), 0)
  const clear = boxes('.rick-x, .cena-x, .clip-x, .vid-count, .wipe-cancel, .pile-x, .site-header .chaos-btn')
  const mid = document.elementFromPoint(w.left + w.width / 2, w.top + 20)
  // the takeover's own ways out: nothing at all may lie over them, the console or anything it moved
  const buried = [...document.querySelectorAll('.rick-x, .cena-x, .clip-x, .wipe-cancel')].filter((e) => {
    const r = e.getBoundingClientRect()
    if (!r.width) return false
    const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
    return !(t && (t === e || e.contains(t)))
  }).map((e) => e.className)
  return {
    visible: all ? 1 - hidden / all : 0, boxes: f.length, blocked: clear.filter((r) => area(w, r) > 0).length, buried,
    onTop: !!mid?.closest('.sudo-win'), docked: document.querySelector('.sudo-layer').classList.contains('docked'), dim: !!document.querySelector('.sudo-dim'),
    w: Math.round(w.width), h: Math.round(w.height), vw: innerWidth, vh: innerHeight, fullscreen: !!document.fullscreenElement,
  }
}, focus)
const dockedWell = (d, name) => {
  check(d.docked && !d.dim, `${name}: opened over it, the console docks with no dim`)
  check(d.w <= Math.min(420, d.vw * 0.8) + 1 && d.h <= d.vh * 0.4 + 1, `${name}: no bigger than 420px / 80vw by 40vh (${d.w} x ${d.h})`)
  check(d.onTop && !d.fullscreen, `${name}: the console is on top, and nothing uses full screen`)
  check(d.boxes > 0 && d.visible >= 0.85, `${name}: ${Math.round(d.visible * 100)}% of the picture stays in view`)
  check(d.blocked === 0, `${name}: the console covers no close button, countdown or Restore order`)
  check(d.buried.length === 0, `${name}: the takeover's close button can still be clicked (${d.buried.join(', ')})`)
}

/** A project page, opened by a real click on one of the small project links. */
const openProject = async (p, i = 0) => {
  const link = p.locator('a.mini').nth(i)
  await link.scrollIntoViewIfNeeded()
  await link.click({ force: true })
  await seen(p, '.page')
  await wait(p, 900)
}
const backHome = async (p) => { await p.goBack(); await gone(p, '.page'); await wait(p, 900) }

const section = async (name, fn) => {
  if (ONLY && !ONLY.includes(name)) return
  console.log(`--- ${name}`)
  try { await fn() } catch (e) { check(false, `${name} threw: ${e.message.split('\n')[0]}`) }
}

await section('meter', async () => {
  const { ctx, p } = await chaosPage()
  const outside = () => p.evaluate(() => [...document.body.children].filter((e) => !e.matches('.sudo-layer, .sudo-live, script')).map((e) => e.innerText).join('\n'))
  check(!/\btokens?\b|usage/i.test(await outside()), 'nothing on the page outside the console mentions it')
  await wait(p, 1500)
  const sent = []
  p.on('request', (r) => sent.push({ url: r.url(), method: r.method(), body: r.postData() }))
  await openConsole(p)
  const m = await meter(p)
  check(m.now >= 0 && m.now <= 45, `a new visitor's meter shows a sensible share used (${m.now}%)`)
  check(m.min === '0' && m.max === '100' && !!m.label, 'a progress bar with min, max and a label')
  check(m.text.trim() === `Usage: ${m.now}% used`, `it reads "${m.text.trim()}"`)
  for (const line of ['ls', 'whoami', 'banana', 'make me a sandwich']) { await enter(p, line); await wait(p, 200) }
  await wait(p, 1200)
  check((await meter(p)).now > m.now, 'using the console fills the bar')
  check(!/\b\d+(\.\d+)? ?(tokens?|points?)\b/i.test(await screen(p)), 'no count of tokens or points anywhere')
  await closeConsole(p)
  await wait(p, 600)
  check(!/\btokens?\b|usage/i.test(await outside()), 'closed again, nothing on the page mentions it')
  const odd = sent.filter((r) => r.method !== 'GET' || r.body || !r.url.startsWith(new URL(base).origin) || !/\.(js|css|woff2?|png|jpe?g|webp|avif|svg|mp4|webm|json)(\?|$)/.test(r.url))
  check(odd.length === 0, `the usage limit sends nothing: only the site's own files were asked for (${odd.map((r) => r.url).slice(0, 3).join(', ')})`)
  const cookies = (await ctx.cookies()).map((c) => c.name)
  check(cookies.every((n) => n === 'chaos_progress_3'), `no extra progress-cookie name (${cookies.join(', ')})`)
  check(!(await p.evaluate(() => Object.keys(localStorage).some((k) => /token|usage|pace/i.test(k)))), 'and no storage entry of its own')
  await ctx.close()
})

await section('earning', async () => {
  const { ctx, p } = await newPage()
  await until(p, () => !!JSON.parse(localStorage.getItem('chaos-progress') ?? '{}').pace)
  await setBalance(p, 10)
  await p.locator('#work').scrollIntoViewIfNeeded()
  const before = await balance(p)
  for (let i = 0; i < 8; i++) await p.mouse.wheel(0, 900)
  for (let i = 0; i < 8; i++) await p.mouse.wheel(0, -900)
  await wait(p, 900)
  check(Math.abs((await balance(p)) - before) < 0.05, 'scrolling gives nothing')
  await p.evaluate(() => document.querySelectorAll('a.mini')[1].click())
  await seen(p, '.page')
  await wait(p, 900)
  check(Math.abs((await balance(p)) - before) < 0.05, 'a click made by a script gives nothing')
  await backHome(p)
  const b0 = await balance(p)
  await openProject(p, 0)
  const b1 = await balance(p)
  check(b1 - b0 >= 11.9, `opening a project for the first time adds to the balance (+${(b1 - b0).toFixed(1)})`)
  const tabs = p.locator('.page .view-tabs [role="tab"]')
  if (await tabs.count()) {
    await tabs.nth(1).click(); await wait(p, 600)
    const b2 = await balance(p)
    check(b2 > b1 + 3.9, `using a tab adds to it too (+${(b2 - b1).toFixed(1)})`)
  }
  await backHome(p)
  const s0 = await balance(p)
  for (let i = 0; i < 14; i++) { await openProject(p, 0); await backHome(p) }
  const gain = (await balance(p)) - s0
  check(gain > 0 && gain <= 3.2 + 3, `opening the same one over and over is capped (+${gain.toFixed(1)} for 14 more times)`)
  await ctx.close()
})

await section('warnings', async () => {
  const { ctx, p } = await chaosPage()
  await openConsole(p)
  await setBalance(p, 28)
  const lines = {
    gentle: ['Usage is getting high.', 'That is a lot of terminal', 'you are running warm', 'Usage is climbing.'],
    firm: ['Almost out of tokens.', 'scraping the bottom', 'Nearly empty.', 'Last drops.'],
    limit: ['Usage limit reached.', 'That was the last of it.', 'Tank empty.'],
  }
  const said = (text, kind) => lines[kind].reduce((n, l) => n + count(text, l), 0)
  await enter(p, 'make me a sandwich'); await wait(p, 500) // 18 left: 82% used
  check((await meter(p)).now >= 80 && said(await screen(p), 'gentle') === 1, 'at 80% used: the gentle warning')
  check(said(await spoken(p), 'gentle') === 1, 'it is announced to screen readers')
  await shot(p, 'meter-80')
  await enter(p, 'pwd'); await wait(p, 300)
  check(said(await screen(p), 'gentle') === 1, 'only once')
  await enter(p, 'make me a sandwich'); await wait(p, 500) // about 5 left
  check(said(await screen(p), 'firm') === 1 && said(await spoken(p), 'firm') === 1, `at 95% used: the firm one (${(await meter(p)).now}%)`)
  await shot(p, 'meter-95')
  let full = false
  for (let i = 0; i < 14 && !full; i++) { await enter(p, 'pwd'); await wait(p, 150); full = (await meter(p)).now === 100 }
  check(full, 'then the bar is full')
  await wait(p, 1600)
  const t = await screen(p)
  check(said(t, 'limit') >= 1 && said(await spoken(p), 'limit') >= 1, 'at 100%: the limit notice, announced')
  check(said(t, 'gentle') === 1 && said(t, 'firm') === 1, 'each warning was given once')
  await shot(p, 'meter-100')
  await ctx.close()
})

await section('stopped', async () => {
  // [what to type, what shows it is playing, its achievement]
  for (const [line, playing, ach] of [['roll', '.rick-video', 'roll'], ['cat', '.clip-video', 'cat'], ['coffee', '.coffee-brew, .coffee-flood', 'coffee'], ['omae', '.clip-video, .omae', 'omae'], ['rm -rf /', '.wipe', 'rootkit']]) {
    const { ctx, p } = await chaosPage()
    await openConsole(p)
    await setBalance(p, 100)
    await enter(p, line)
    const started = await seen(p, playing, 9000)
    check(started && (await found(p)).includes(ach), `${line}: it starts, and its achievement is given then`)
    await wait(p, 200)
    await setBalance(p, 1) // not enough for the next installment
    const robot = await until(p, () => /Out of tokens|Ran dry|budget reasons/.test(document.querySelector('.toast')?.textContent ?? ''), null, 14000)
    if (line === 'roll') await shot(p, 'stopped-midway')
    check(robot, `${line}: stopped when the next installment cannot be paid, and the robot says why`)
    await wait(p, 900)
    const left = await leftovers(p)
    check(left.length === 0, `${line}: nothing is left behind (${left.join(', ')})`)
    check(await usable(p), `${line}: the page can be used again`)
    check(await p.evaluate(() => !document.activeElement || document.activeElement === document.body || document.activeElement.isConnected), `${line}: focus is not lost on something that is gone`)
    check(await openConsole(p), `${line}: the console opens again`)
    await wait(p, 1500) // lines written while it was shut type themselves out
    const t = await screen(p)
    check(/Usage limit reached\./.test(t), `${line}: with the limit notice in it`)
    if (line === 'rm -rf /') check(t.includes('wipe cancelled: usage limit reached'), 'the pretend wipe says it was cancelled')
    await ctx.close()
  }
})

await section('refuse-start', async () => {
  const { ctx, p } = await chaosPage()
  await openConsole(p)
  await setBalance(p, 2)
  await enter(p, 'roll'); await wait(p, 1600)
  check((await win(p).count()) === 1 && !(await p.locator('.rick').count()) && !(await found(p)).includes('roll'), 'an effect whose first installment cannot be paid never starts')
  check(Math.abs((await balance(p)) - 2) < 0.1, 'and nothing is taken')
  await ctx.close()
})

await section('zero', async () => {
  const { ctx, p } = await chaosPage()
  await setBalance(p, 0)
  await openConsole(p)
  await wait(p, 1200)
  let t = await screen(p)
  check(/Usage limit reached\. Interact with the site to continue using the terminal\./.test(t) && !/Permissions|Welcome|back door|root shell/.test(t), 'with nothing left, the limit notice takes the welcome line\'s place')
  await shot(p, 'limit-notice')
  await enter(p, 'clear'); await wait(p, 200)
  check((await screen(p)).split('\n').length <= 2, 'clear still works')
  await enter(p, 'exit')
  check(await gone(p, '.sudo-win', 3000), 'so does exit')
  await openConsole(p)
  await p.keyboard.press('Escape')
  check(await gone(p, '.sudo-win', 3000), 'and Escape')
  await openConsole(p)
  check(await closeConsole(p), 'and the close button')
  await openConsole(p)
  await enter(p, 'clear')
  const want = ['Usage limit reached. Interact with the site', 'Still no tokens. The site has projects. Try them.', 'The tokens are not that kind of tokens. Go explore.', 'Please stop typing at the empty tank.']
  for (let i = 0; i < 4; i++) { await enter(p, ['ls', 'coffee', 'help', 'kill rick'][i]); await wait(p, 250) }
  await wait(p, 1200)
  t = await screen(p)
  check(want.every((w, i) => t.indexOf(w) >= 0 && (i === 0 || t.indexOf(w) > t.indexOf(want[i - 1]))), 'refusals escalate, in order')
  check((await p.locator('.sudo-scroll .sl-in .sh-ok, .sudo-scroll .sl-in .sh-bad').count()) === 0, 'a line turned away is not coloured green or red, so the empty tank cannot be used to try words')
  check(!(await p.locator('.coffee-brew').count()), 'and nothing runs')
  await enter(p, 'ls'); await wait(p, 60)
  check(await p.locator('.sudo-frame.shake').count() === 1, 'the fifth shakes the window')
  check(await until(p, () => /sigh/.test(document.querySelector('.toast')?.textContent ?? ''), null, 3000), 'and the robot sighs')
  for (let i = 0; i < 3; i++) { await wait(p, 200); await enter(p, 'ls') }
  check(await gone(p, '.sudo-win', 4000), 'after eight in a row the console closes itself')
  check(await until(p, () => /Terminal closed to protect you from yourself/.test(document.querySelector('.toast')?.textContent ?? ''), null, 4000), 'and the robot says why')
  check(/Terminal closed to protect you/.test(await spoken(p)), 'announced to screen readers')
  // typing a hidden word on the page: terminal only, so nothing runs, and it costs nothing
  await p.evaluate(() => document.activeElement?.blur?.())
  const z = await balance(p)
  await type(p, 'coffee'); await wait(p, 900)
  check(!(await p.locator('.coffee-brew, .coffee-flood').count()) && (await balance(p)) >= z, 'a word typed on the page runs nothing (terminal only) and costs nothing')
  // the site itself fills the tank again
  await setBalance(p, 0)
  await openProject(p, 0)
  await backHome(p)
  check((await balance(p)) >= 0.5, 'looking at a project fills it again')
  await openConsole(p)
  await enter(p, 'pwd'); await wait(p, 900)
  check(/\/home\/victim\/portfolio/.test(await screen(p)), 'and the console works again')
  await ctx.close()
})

await section('day', async () => {
  const { ctx, p } = await chaosPage({}, () => {
    if (sessionStorage.getItem('seeded')) return
    sessionStorage.setItem('seeded', '1')
    const t = Date.now() - 25 * 3600 * 1000
    localStorage.setItem('chaos-progress', JSON.stringify({ epoch: 3, schema: 1, updated: t, found: {}, pace: { b: 0, at: t, d: '2000-01-01', s: [], w: 3 } }))
  })
  await openConsole(p)
  check((await meter(p)).now === 0, `a day later the tank is full (${(await meter(p)).now}% used)`)
  await ctx.close()
})

await section('quiet', async () => {
  const { ctx, p } = await chaosPage()
  await openConsole(p)
  await enter(p, 'help'); await wait(p, 1500)
  let t = await screen(p)
  check(/Built in: help, whoami, ls, history, clear, exit, man sudo\./.test(t), 'help lists the commands')
  check((await p.locator('.sudo-scroll .sl-man .sh-exe').allInnerTexts()).join(' ').includes('help whoami ls history clear exit man sudo'), 'with the command names coloured')
  await enter(p, 'clear'); await enter(p, 'ls'); await wait(p, 700)
  t = await screen(p)
  check(/notes\.txt/.test(t) && !/\b(coffee|omae|cookie|roll|moon)\b/.test(t), 'ls lists a few harmless files and nothing not found')
  await enter(p, 'cat notes.txt'); await wait(p, 900)
  check(/TODO: sleep/.test(await screen(p)), 'cat reads one')
  await enter(p, 'clear'); await enter(p, 'man sudo'); await wait(p, 600)
  const man = await p.locator('.sudo-scroll').evaluate((e) => [...e.querySelectorAll('.sl:not(.sl-in)')].map((x) => x.textContent).join('\n'))
  check(/SUDO\(1\)/.test(man) && !/\b(whoami|ls|history|help|clear|exit)\b/.test(man), 'the manual still reads, and lists no built-in')
  // terminal colours: a command it knows turns green, one it does not turns red
  await enter(p, 'clear'); await enter(p, 'whoami'); await enter(p, 'banana -x'); await wait(p, 900)
  const tones = () => p.evaluate(() => [...document.querySelectorAll('.sudo-scroll .sl-in')].map((l) => [...l.querySelectorAll('.sh-ok, .sh-bad, .sh-cmd')].map((e) => `${e.className}:${e.textContent}`).join(' ')))
  const painted = await tones()
  check(painted.includes('sh-ok:whoami') && painted.includes('sh-bad:banana'), `typed commands are coloured by their answer (${painted.join(' | ')})`)
  const contrast = await p.evaluate(() => {
    const lum = (c) => { const [r, g, b] = c.match(/\d+/g).slice(0, 3).map(Number).map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4 }); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
    const back = lum(getComputedStyle(document.querySelector('.sudo-frame')).backgroundColor)
    return Math.min(...[...document.querySelectorAll('.sudo-win [class^="sh-"]')].map((e) => (back + 0.05) / (lum(getComputedStyle(e).color) + 0.05)))
  })
  check(contrast >= 4.5, `every colour is easy to read (lowest ${contrast.toFixed(1)}:1)`)
  await shot(p, 'colours')
  for (const [line, re] of [['top', /one process/], ['curl example.com', /does not go outside/], ['df -h', /8 bits total/], ['apt update', /already perfect/]]) {
    await enter(p, 'clear'); await enter(p, line); await wait(p, 1200)
    check(re.test(await screen(p)), `${line}: its own reply`)
  }
  await ctx.close()
})

/** Starts an effect the way a visitor would meet it, and waits until it is on screen. */
const start = async (p, what) => {
  if (what === 'rick' || what === 'cena') { await takeover(p, what) } else { await openConsole(p); await setBalance(p, 100); await enter(p, what) }
  const sel = { rick: '.rick-video', cena: '.cena-video', cat: '.clip-video', coffee: '.coffee-flood', omae: '.clip-video, .omae' }[what]
  const ok = await seen(p, sel, 12000)
  await gone(p, '.sudo-win', 4000)
  await wait(p, what === 'coffee' ? 150 : 900)
  return ok
}
const FOCUS = { rick: '.rick-video, .rick-x, .rick .vid-count', cena: '.cena-video, .cena-b, .cena-x, .cena .vid-count', cat: '.clip-video, .clip-x, .clip .vid-count', coffee: '.coffee-flood', omae: '.clip-video, .clip-x, .clip .vid-count' }

await section('kill', async () => {
  for (const [what, command] of [['rick', 'kill rick'], ['cena', 'kill jumpscare'], ['cat', 'kill -9 cat'], ['coffee', 'kill flood'], ['omae', 'pkill -f popup']]) {
    const { ctx, p } = await chaosPage()
    await setBalance(p, 100)
    check(await start(p, what), `${what}: it plays`)
    check(await openConsole(p), `${what}: the console opens over it`)
    if (what !== 'coffee') dockedWell(await docking(p, FOCUS[what]), what)
    if (what === 'rick') await shot(p, 'kill-before')
    await setBalance(p, 100)
    await enter(p, command)
    await wait(p, 350)
    if (what === 'rick') { check(/SIGKILL delivered to rick\.mp4|rick\.mp4 terminated/.test(await screen(p)), 'with a line of its own'); await shot(p, 'kill-after') }
    const t0 = Date.now()
    check(await gone(p, '.sudo-win', 3000), `${what}: ${command}, and the console closes itself (${Date.now() - t0} ms after)`)
    await wait(p, 700)
    const left = await leftovers(p)
    check(left.length === 0, `${what}: stopped cleanly (${left.join(', ')})`)
    check(await usable(p), `${what}: the page can be used`)
    await ctx.close()
  }
})

await section('kill-more', async () => {
  // the Moon's collapse
  const m = await chaosPage()
  const from = await m.p.evaluate(() => scrollY)
  await m.p.locator('.moon').click()
  await seen(m.p, '.pile-note', 9000)
  await openConsole(m.p)
  check((await m.p.locator('.sudo-layer.docked .sudo-win').getAttribute('data-dock'))?.startsWith('bottom'), 'moon: the console docks low, clear of the note')
  await setBalance(m.p, 100); await enter(m.p, 'kill gravity')
  await gone(m.p, '.sudo-win', 4000); await wait(m.p, 1800)
  let left = await leftovers(m.p)
  const at = await m.p.evaluate(() => scrollY)
  check(left.length === 0 && Math.abs(at - from) < 40 && (await usable(m.p)), `kill gravity: the page is back, where it was (${left.join(', ')} scroll ${from} -> ${at})`)
  await m.ctx.close()
  // the portrait and the pretend wipe, both started from the console
  for (const [line, name, sel] of [['idris', 'portrait', '.summon'], ['rm -rf /', 'wipe', '.wipe']]) {
    const { ctx, p } = await chaosPage()
    await openConsole(p); await setBalance(p, 100); await enter(p, line)
    check(await seen(p, sel, 9000), `${name}: it shows`)
    await gone(p, '.sudo-win', 4000)
    check(await openConsole(p), `${name}: the console opens over it`)
    await setBalance(p, 100); await enter(p, `kill ${name}`)
    await gone(p, '.sudo-win', 4000); await wait(p, 1800)
    left = await leftovers(p)
    check(left.length === 0 && (await usable(p)), `kill ${name}: gone, and the page works (${left.join(', ')})`)
    await ctx.close()
  }
  // the cookie
  const c = await chaosPage()
  await openConsole(c.p); await setBalance(c.p, 100); await enter(c.p, 'cookie')
  await seen(c.p, '.cookie', 9000); await gone(c.p, '.sudo-win', 4000); await wait(c.p, 600)
  await openConsole(c.p); await setBalance(c.p, 100); await enter(c.p, 'kill cookie')
  await gone(c.p, '.sudo-win', 4000); await wait(c.p, 6000)
  check((await c.p.locator('.cookie, .cookie-pile, .cookie-storm, .gulp, .scout-dock.stuffed').count()) === 0, 'kill cookie: the banner, the pile and the feast are gone, and nothing comes back')
  await c.ctx.close()
})

await section('julien', async () => {
  // everything found but one: the hint robot answers with the "tell me, tell me" clip
  const registry = readFileSync(new URL('../src/chaos/secretsRegistry.ts', import.meta.url), 'utf8')
  const have = [...registry.matchAll(/[ ,]ach: '([a-z0-9-]+)'/g)].map((m) => m[1]).filter((a) => a !== 'cv' && a !== 'asked')
  const { ctx, p } = await chaosPage({}, (ids) => {
    if (sessionStorage.getItem('seeded')) return
    sessionStorage.setItem('seeded', '1')
    const t = Date.now() - 100000
    localStorage.setItem('chaos-progress', JSON.stringify({ epoch: 3, schema: 1, updated: t, found: Object.fromEntries(ids.map((id, i) => [id, { found: true, at: t + i, help: 0 }])) }))
  }, have)
  await p.locator('.hb-btn').click()
  for (let i = 0; i < 16 && !(await p.locator('.clip-video').count()); i++) {
    const opts = p.locator('.hb-opts button')
    if ((await opts.count()) === 2) await opts.nth(i % 2).click()
    else if (await opts.count()) await opts.first().click()
    await wait(p, 500)
  }
  check(await seen(p, '.clip-video', 8000), 'julien: the clip plays')
  await wait(p, 4000) // long enough that closing it would count as watched
  await openConsole(p)
  dockedWell(await docking(p, '.clip-video, .clip-x, .clip .vid-count'), 'julien')
  await setBalance(p, 100); await enter(p, 'kill julien')
  await gone(p, '.sudo-win', 4000); await wait(p, 900)
  const left = await leftovers(p)
  check(left.length === 0, `kill julien: stopped cleanly (${left.join(', ')})`)
  check(!(await found(p)).includes('asked'), 'and a killed clip earns nothing for watching it')
  await ctx.close()
})

await section('dock-small', async () => {
  for (const what of ['rick', 'cena']) {
    const { ctx, p } = await chaosPage({ viewport: { width: 1280, height: 720 } })
    await start(p, what)
    await openConsole(p)
    dockedWell(await docking(p, FOCUS[what]), `${what} at 1280x720`)
    await shot(p, `dock-${what}-1280`)
    await ctx.close()
  }
  const { ctx, p } = await chaosPage()
  await openConsole(p); await setBalance(p, 100); await enter(p, 'coffee')
  await seen(p, '.coffee-flood', 9000)
  await openConsole(p)
  if (await p.locator('.coffee-flood').count()) dockedWell(await docking(p, FOCUS.coffee), 'flood')
  await ctx.close()
})

await section('untouched', async () => {
  const { ctx, p } = await chaosPage()
  await openProject(p, 0)
  await openConsole(p)
  for (const line of ['kill rick', 'pkill popup', 'killall video']) { await setBalance(p, 100); await enter(p, line); await wait(p, 300) }
  check(/kill: nothing to kill\. Yet\./.test(await screen(p)), 'with nothing running: "nothing to kill. Yet."')
  check((await p.locator('.page').count()) === 1, 'a project page is never touched')
  await ctx.close()
})

await section('no-shortcut', async () => {
  const { ctx, p } = await chaosPage()
  await start(p, 'rick')
  await openConsole(p)
  for (const line of ['kill', 'killall', 'sudo close', 'sudo kill popups', 'close']) { await setBalance(p, 100); await enter(p, line); await wait(p, 300) }
  const t = await screen(p)
  check(/kill: usage: kill <name>/.test(t) && !/usage:.*\b(rick|cena|cat|julien|flood)\b/.test(t), 'bare kill prints its usage and names nothing')
  check((await p.locator('.rick-video').count()) === 1 && (await win(p).count()) === 1, 'none of them stops anything')
  await p.keyboard.press('Escape')
  await gone(p, '.sudo-win', 3000)
  // the ordinary ways out are as they were
  await p.evaluate(() => { const x = document.querySelector('.rick-x'); x?.click() })
  check((await p.locator('.rick').count()) <= 1, 'the close button still decides when it lets you go')
  await ctx.close()
})

await section('interrupt', async () => {
  const { ctx, p } = await chaosPage()
  await openConsole(p)
  await p.locator('#sudo-input').fill('half a li')
  await takeover(p, 'rick')
  check(await gone(p, '.sudo-win', 5000), 'a takeover that starts by itself closes the console')
  check(await seen(p, '.rick-video', 8000), 'and plays in full')
  await wait(p, 600)
  await openConsole(p)
  check((await p.locator('#sudo-input').inputValue()) === 'half a li', 'the half-typed line is there again')
  check((await screen(p)).includes('Process interrupted.'), 'and the history says what happened')
  await ctx.close()
})

await section('paused', async () => {
  const { ctx, p } = await chaosPage()
  await start(p, 'rick')
  await seen(p, '.rick .vid-count', 8000)
  await wait(p, 1500)
  const seconds = () => p.locator('.rick .vid-count .vc-clock').evaluate((e) => (e.textContent.match(/\d+/g) ?? []).reduce((n, x) => n * 60 + Number(x), 0))
  await openConsole(p)
  const a = await seconds()
  check(/PAUSED/.test(await p.locator('.rick .vid-count').innerText()), 'the countdown says PAUSED while the console is open')
  await shot(p, 'paused')
  await wait(p, 3000)
  const c = await seconds()
  check(a === c, `and stands still (${a} then ${c})`)
  const playing = await p.locator('.rick-video').evaluate((v) => new Promise((r) => { const t = v.currentTime; setTimeout(() => r(v.currentTime > t), 700) }))
  check(playing, 'while the video plays on')
  await closeConsole(p)
  await wait(p, 300)
  const d = await seconds()
  check(Math.abs(d - c) <= 1 && !/PAUSED/.test(await p.locator('.rick .vid-count').innerText()), `closing it carries on from the same number (${c} then ${d})`)
  await wait(p, 2200)
  check((await seconds()) < d, 'and counts again')
  await ctx.close()
  // the Moon: "uh oh" and its own count
  const m = await chaosPage()
  await m.p.locator('.moon').click()
  await seen(m.p, '.pile-note', 9000)
  await m.p.locator('.pile-note button').first().click()
  await seen(m.p, '.wait-note', 5000)
  await wait(m.p, 1200)
  await openConsole(m.p)
  const w0 = await m.p.locator('.wait-note').innerText()
  await wait(m.p, 2600)
  const w1 = await m.p.locator('.wait-note').innerText()
  check(w0 === w1, 'the "uh oh" count stands still too')
  await closeConsole(m.p)
  await wait(m.p, 2200)
  check((await m.p.locator('.wait-note').count()) === 0 || (await m.p.locator('.wait-note').innerText()) !== w1, 'and carries on afterwards')
  await m.ctx.close()
})

await section('away', async () => {
  // switching to another window: the tab is not hidden, but nobody is watching
  const leave = (p) => p.evaluate(() => dispatchEvent(new Event('blur')))
  const back = (p) => p.evaluate(() => dispatchEvent(new Event('focus')))
  const count = (p, sel) => p.locator(sel).evaluate((e) => (e.textContent.match(/\d+/g) ?? []).reduce((n, x) => n * 60 + Number(x), 0))
  const time = (p, sel) => p.locator(sel).evaluate((v) => v.currentTime)
  for (const [what, video, clock] of [['rick', '.rick-video', '.rick .vid-count .vc-clock'], ['cat', '.clip-video', '.clip .vid-count .vc-clock']]) {
    const { ctx, p } = await chaosPage()
    await start(p, what)
    await seen(p, clock, 9000)
    await wait(p, 1500)
    await leave(p)
    await wait(p, 300)
    const [t0, c0] = [await time(p, video), await count(p, clock)]
    await wait(p, 3000)
    const [t1, c1] = [await time(p, video), await count(p, clock)]
    check(Math.abs(t1 - t0) < 0.2 && (await p.locator(video).evaluate((v) => v.paused)), `${what}: in another window the video waits (${t0.toFixed(1)} then ${t1.toFixed(1)})`)
    check(c0 === c1, `${what}: and so does the countdown (${c0} then ${c1})`)
    await back(p)
    await wait(p, 2200)
    check((await time(p, video)) > t1 + 1 && (await count(p, clock)) < c1, `${what}: back again, both carry on from there`)
    await ctx.close()
  }
})

await section('mute', async () => {
  const apart = (p) => p.evaluate(() => {
    const a = document.querySelector('.clip-mute').getBoundingClientRect(), c = document.querySelector('.clip .vid-count').getBoundingClientRect()
    return !(a.left < c.right && c.left < a.right && a.top < c.bottom && c.top < a.bottom)
  })
  const reach = (p) => p.locator('.clip-mute').evaluate((e) => { const r = e.getBoundingClientRect(); const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!t && (t === e || e.contains(t)) })
  const { ctx, p } = await chaosPage()
  await start(p, 'cat'); await seen(p, '.clip .vid-count', 9000); await wait(p, 900)
  check((await apart(p)) && (await reach(p)), 'cat on a computer: the countdown and the mute button are apart')
  await openConsole(p)
  check(await apart(p), 'also while it says PAUSED')
  await ctx.close()
  const ph = await newPage({ ...devices['iPhone 13'], viewport: { width: 390, height: 844 } })
  await enterChaos(ph.p); await wait(ph.p, 900)
  await sayWord(ph.p, 'cat'); await seen(ph.p, '.clip .vid-count', 12000); await wait(ph.p, 900)
  check((await apart(ph.p)) && (await reach(ph.p)), 'cat on a phone: apart there too')
  await shot(ph.p, 'cat-phone')
  await ph.ctx.close()
})

await section('killer', async () => {
  const { ctx, p } = await chaosPage()
  await openConsole(p); await setBalance(p, 100); await enter(p, 'cookie')
  await seen(p, '.cookie', 8000); await gone(p, '.sudo-win', 4000); await wait(p, 1500)
  await openConsole(p); await setBalance(p, 100); await enter(p, 'cat')
  await seen(p, '.clip-video', 8000); await gone(p, '.sudo-win', 4000); await wait(p, 600)
  await openConsole(p); await setBalance(p, 100)
  await enter(p, 'kill cat')
  check(await until(p, () => !!JSON.parse(localStorage.getItem('chaos-progress') ?? '{"found":{}}').found.killer, null, 4000), 'a kill with two effects running earns "Process killer"')
  await ctx.close()
  const three = await chaosPage()
  for (const [word, name, sel] of [['cat', 'cat', '.clip-video'], ['coffee', 'flood', '.coffee-brew, .coffee-flood'], ['idris', 'portrait', '.summon']]) {
    await openConsole(three.p); await setBalance(three.p, 100); await enter(three.p, word)
    await seen(three.p, sel, 9000); await gone(three.p, '.sudo-win', 4000)
    check(!(await found(three.p)).includes('killer'), `not yet before kill ${name}`)
    await openConsole(three.p); await setBalance(three.p, 100); await enter(three.p, `kill ${name}`)
    await gone(three.p, '.sudo-win', 4000); await wait(three.p, 600)
  }
  check((await found(three.p)).includes('killer'), 'three kills in one visit earn it too')
  await three.ctx.close()
})

await section('reduced', async () => {
  const { ctx, p } = await chaosPage({ reducedMotion: 'reduce' })
  await openConsole(p)
  check((await meter(p)).now >= 0 && (await p.locator('.sudo-use-bar i').evaluate((e) => parseFloat(getComputedStyle(e).transitionDuration))) < 0.01, 'reduced motion: the meter does not animate')
  await setBalance(p, 100); await enter(p, 'coffee'); await wait(p, 2500)
  check((await leftovers(p)).length === 0 && (await balance(p)) > 90, 'a still version is charged one installment only')
  await takeover(p, 'rick')
  await seen(p, '.rick-video', 8000); await wait(p, 600)
  await openConsole(p)
  dockedWell(await docking(p, FOCUS.rick), 'reduced motion, rick')
  await setBalance(p, 100); await enter(p, 'kill rick'); await wait(p, 1800)
  check((await leftovers(p)).length === 0, 'and kill stops it')
  await ctx.close()
})

await section('phone', async () => {
  const { ctx, p } = await newPage({ ...devices['iPhone 13'], viewport: { width: 390, height: 844 } })
  await enterChaos(p)
  await wait(p, 900)
  await sayWord(p, 'sudo'); await type(p, 'sudo'); await wait(p, 900)
  check((await win(p).count()) === 0 && (await p.locator('.sudo-use').count()) === 0, 'a phone has no console and no meter')
  await openProject(p, 0)
  check((await balance(p)) === null, 'and keeps no balance at all')
  const cookie = (await ctx.cookies()).find((c) => c.name === 'chaos_progress_3')?.value ?? ''
  check(!cookie.includes('~'), 'its cookie holds only the ids, as before')
  check(await p.evaluate(() => !performance.getEntriesByType('resource').some((r) => /\/earn-/.test(r.name))), 'and never fetches the part that watches what is earned')
  await ctx.close()
})

check(errors.length === 0, `no page errors (${errors.slice(0, 3).join(' | ')})`)
await b.close()
console.log(bad ? `${bad} FAILED` : 'ALL PASSED')
process.exit(bad ? 1 : 0)
