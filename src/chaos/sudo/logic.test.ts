import { afterEach, describe, expect, it, vi } from 'vitest'
import text from '../../content/jokes/sudo.json'
import usage from '../../content/jokes/usage.json'
import { SECRETS, commandSecrets, foundFor, lastLeft, nextToHint, secretsFor, totalFor, type SecretEntry } from '../secretsRegistry'
import { EM_DASH } from '../../test/fs'
import {
  EGG_KEYS, MAX_LINES, TYPE_CAP_MS, closeTo, complete, createBags, createHistory, distance, joinPageSudo, keepLast, manPage,
  readKill, resolve, stripSudo, typeDuration, typesInstantly, type Context,
} from './logic'

const secrets = commandSecrets()
const COMMANDS = secrets.map((s) => s.command!)
const HIDDEN = secrets.filter((s) => !s.requiresUnlock)
const locked = { secrets, unlocked: (e: SecretEntry) => !e.requiresUnlock }
const open = { secrets, unlocked: () => true }
const at = (line: string, ctx: Context = open) => resolve(line, ctx)

describe('spellings', () => {
  it('runs every hidden word with and without the sudo prefix, in every accepted spelling', () => {
    for (const s of HIDDEN) {
      const w = s.command!
      for (const line of [w, `sudo ${w}`, `sudo_${w}`, `sudo-${w}`, `SUDO ${w.toUpperCase()}`, `  sudo   ${w}  `, `sudo sudo ${w}`]) {
        const a = at(line)
        expect(a.k, line).toBe('secret')
        expect(a.k === 'secret' && a.entry.id, line).toBe(s.id)
      }
    }
  })
  it('estop needs an explicit sudo, even once it is earned', () => {
    for (const line of ['sudo estop', 'sudo_estop', 'sudo-estop', 'SUDO ESTOP']) expect(at(line).k, line).toBe('secret')
    expect(at('estop')).toMatchObject({ k: 'locked', hadSudo: false })
  })
  it('estop is refused before it is earned', () => {
    for (const line of ['sudo estop', 'sudo_estop', 'sudo-estop']) expect(at(line, locked)).toMatchObject({ k: 'locked', hadSudo: true })
  })
  it('reads the manual, repeats, the sandwich and the pretend wipe', () => {
    for (const line of ['man sudo', 'sudo -l', '-l', 'MAN SUDO']) expect(at(line), line).toEqual({ k: 'builtin', name: 'man' })
    for (const line of ['!!', 'sudo !!']) expect(at(line).k, line).toBe('repeat')
    for (const line of ['make me a sandwich', 'make a sandwich', 'sudo make me a sandwich', 'sudo_make_me_a_sandwich', 'Make Me A Sandwich']) expect(at(line).k, line).toBe('sandwich')
    for (const line of ['rm -rf /', 'sudo rm -rf /', 'sudo rm -rf *', 'rm -rf *', 'SUDO RM -RF /']) expect(at(line).k, line).toBe('wipe')
    // any other rm is only a reply: nothing but those exact lines starts the show
    for (const line of ['rm', 'rm -rf', 'rm -rf /home', 'sudo rm file']) expect(at(line), line).toEqual({ k: 'egg', egg: 'rm' })
  })
  it('answers the built-ins, and "sudo" on its own gives help', () => {
    for (const name of ['help', 'whoami', 'ls', 'history', 'clear', 'exit']) expect(at(`sudo ${name}`)).toEqual({ k: 'builtin', name })
    expect(at('sudo')).toEqual({ k: 'builtin', name: 'help' })
    expect(at('   ')).toEqual({ k: 'empty' })
  })
  it('carries a "sudo" typed on the page into the first line of the console', () => {
    for (const v of [' estop', '_estop', '-estop']) expect(joinPageSudo(v), v).toBe('sudo estop')
    expect(joinPageSudo('estop')).toBe('estop')
    expect(joinPageSudo(' -l')).toBe('sudo -l')
    expect(stripSudo('sudoku').hadSudo).toBe(false)
  })
  it('has a reply for every common terminal line, and never mistakes one for a hidden word', () => {
    for (const line of EGG_KEYS) {
      if (line === 'make') continue
      const a = at(line)
      expect(a.k, line).toBe('egg')
      if (a.k === 'egg') expect({ ...text.eggs, ...usage.fake }, a.egg).toHaveProperty(a.egg)
    }
    expect(at('make').k).toBe('egg')
    expect(at('sudo su')).toEqual({ k: 'egg', egg: 'su' })
    expect(at('ping google.com')).toEqual({ k: 'egg', egg: 'ping' })
    expect(at('sudo hire idris')).toEqual({ k: 'egg', egg: 'hire' })
  })
  it('says warm for a near miss and cold for the rest', () => {
    for (const w of ['coffe', 'cofee', 'cofffee', 'rol', 'orll', 'omea', 'idrs', 'cta', 'cookei']) expect(at(w), w).toMatchObject({ k: 'unknown', warm: true })
    for (const w of ['banana', 'xylophone', 'q']) expect(at(w), w).toMatchObject({ k: 'unknown', warm: false })
    expect(distance('cat', 'act')).toBe(1)
    expect(closeTo('cat', 'cat')).toBe(false)
  })
})

describe('the quiet built-ins', () => {
  it('still work for whoever knows them', () => {
    for (const line of ['ls -la', 'ls -l -a']) expect(at(line), line).toEqual({ k: 'builtin', name: 'ls' })
    for (const line of ['cd /', 'pwd', 'echo hi', 'date', 'uname -a', 'which sudo', 'man ls']) expect(at(line).k, line).toBe('egg')
    expect(at('cat notes.txt')).toEqual({ k: 'file', name: 'notes.txt' })
    expect(at('cat'), 'on its own it is still the hidden word').toMatchObject({ k: 'secret' })
  })
  it('answers a dozen and more real-looking Linux commands, each in its own words', () => {
    const fake = Object.keys(usage.fake)
    expect(fake.length).toBeGreaterThanOrEqual(12)
    for (const c of fake) expect(at(`${c} something`), c).toEqual({ k: 'egg', egg: c })
    expect(new Set(Object.values(usage.fake).map((l) => l.en)).size).toBe(fake.length)
  })
  it('are named nowhere the visitor is told things: the welcome, help, the manual, the eggs and the file list', () => {
    const told = [...text.welcome, ...usage.help, ...Object.values(text.eggs), ...Object.values(usage.fake), ...text.bugs, text.man.nameLine, text.man.title, text.teach]
    for (const l of told) expect(l.en, l.en).not.toMatch(/\b(whoami|ls|history|pwd|uname|man sudo)\b|\b(type|try) (help|exit|clear)\b/i)
    for (const l of usage.help) expect(l.en).not.toMatch(/\b(help|exit|clear)\b/i)
    const manual = manPage({ lang: 'en', secrets, bug: text.bugs[0].en, found: () => true, unlocked: () => true, text: { title: text.man.title, nameLine: text.man.nameLine, youNo: text.man.youNo, youYes: text.man.youYes, estopLocked: text.man.estopLocked, describe: (e) => e.name.en } }).join('\n')
    expect(manual).not.toMatch(/\b(whoami|ls|history|help|exit|clear)\b/)
    expect(usage.help[0].en).toBe('The robot says: you already know how to do this.')
    expect(usage.help.length).toBeGreaterThanOrEqual(5)
  })
})

describe('the kill commands', () => {
  const t = (line: string) => { const a = at(line); expect(a.k, line).toBe('kill'); return a.k === 'kill' ? a.targets : null }
  it('stop an effect by its name or a close one, with or without flags', () => {
    for (const line of ['kill rick', 'kill -9 rick', 'sudo kill rick', 'KILL Rick', 'killall rick', 'kill rick.mp4', 'kill rickroll']) expect(t(line), line).toEqual(['rick'])
    for (const [line, g] of [['kill cena', 'cena'], ['kill jumpscare', 'cena'], ['killall cena', 'cena'], ['kill cat', 'cat'], ['kill julien', 'julien'], ['kill king julien', 'julien'], ['kill flood', 'flood'], ['kill coffee', 'flood'], ['kill omae', 'omae'], ['kill cookie', 'cookie'], ['pkill rick', 'rick']] as const) expect(t(line), line).toEqual([g])
    expect(t('killall video')).toEqual(['rick', 'cena', 'omae', 'cat', 'julien'])
    for (const line of ['pkill popup', 'pkill -f popup', 'pkill popups', 'pkill pop-up', 'pkill -f Pop_Ups', 'pkill pop up', 'PKILL -F POPUP']) expect(t(line), line).toBe('popups')
  })
  it('have no plain-English shortcut', () => {
    for (const line of ['sudo close', 'close', 'stop', 'sudo stop', 'close popups']) expect(at(line).k, line).toBe('unknown')
    for (const line of ['sudo kill popups', 'kill popup', 'killall popups', 'kill all', 'kill everything', 'kill video', 'pkill video']) expect(t(line), line).toBeNull()
  })
  it('do nothing when no name is given', () => {
    for (const line of ['kill', 'killall', 'pkill', 'kill -9', 'pkill -f']) expect(at(line), line).toMatchObject({ k: 'kill', word: '', targets: null })
    expect(readKill('killer')).toBeNull()
    expect(readKill('skill rick')).toBeNull()
  })
})

describe('Tab completion', () => {
  it('completes found words only, never one of its own commands', () => {
    for (const typed of ['wh', 'hel', 'l', 'ex', 'man', 'kil']) expect(complete(typed, []).options, typed).toEqual([])
    expect(complete('cof', []).value).toBe('cof') // not found yet: nothing
    expect(complete('cof', ['coffee']).value).toBe('coffee')
    expect(complete('sudo_cof', ['coffee']).value).toBe('sudo_coffee')
  })
  it('never lists an unfound word, whatever is typed', () => {
    const letters = 'abcdefghijklmnopqrstuvwxyz'
    for (const found of [[], ['coffee'], ['roll', 'estop']]) {
      for (const a of letters) for (const b of ['', ...letters]) {
        const r = complete(a + b, found)
        for (const o of r.options) expect(found, `${a}${b}: ${o}`).toContain(o)
        for (const c of COMMANDS.filter((x) => !found.includes(x))) expect(r.value, a + b).not.toBe(c)
      }
    }
  })
  it('lists several matches and fills what they share', () => {
    const r = complete('c', ['coffee', 'cat', 'cookie'])
    expect(r.options).toEqual(['cat', 'coffee', 'cookie'])
    expect(r.value).toBe('c')
    expect(complete('co', ['coffee', 'cookie']).value).toBe('co')
  })
  it('does nothing on an empty line, so Tab can move on', () => { expect(complete('', ['coffee']).options).toEqual([]) })
})

describe('history', () => {
  it('walks up and down, and ends on an empty line', () => {
    const h = createHistory()
    expect(h.prev()).toBeNull()
    for (const c of ['help', 'coffee', 'ls']) h.push(c)
    expect([h.prev(), h.prev(), h.prev(), h.prev()]).toEqual(['ls', 'coffee', 'help', 'help'])
    expect([h.next(), h.next(), h.next()]).toEqual(['coffee', 'ls', ''])
  })
  it('"sudo !!" repeats the last real command, not an earlier repeat', () => {
    const h = createHistory()
    expect(h.last()).toBeNull()
    h.push('sudo !!')
    expect(h.last()).toBeNull()
    h.push('sudo coffee'); h.push('!!'); h.push('sudo !!')
    expect(h.last()).toBe('sudo coffee')
  })
  it('keeps the last 50 lines of the scrollback', () => {
    const lines = Array.from({ length: 80 }, (_, i) => i)
    expect(keepLast(lines)).toHaveLength(MAX_LINES)
    expect(keepLast(lines)[0]).toBe(30)
  })
  it('types at 25 ms a letter, never longer than a second, and prints long output at once', () => {
    expect(typeDuration('abcd')).toBe(100)
    expect(typeDuration('x'.repeat(500))).toBe(TYPE_CAP_MS)
    expect(typesInstantly('x'.repeat(200))).toBe(true)
    expect(typesInstantly('a\nb')).toBe(true)
    expect(typesInstantly('short')).toBe(false)
  })
  it('a pool is used up before any line comes back, and never twice in a row', () => {
    const draw = createBags()
    const pool = Array.from({ length: 7 }, (_, i) => i)
    let last = -1
    for (let round = 0; round < 30; round++) {
      const got: number[] = []
      for (let i = 0; i < 7; i++) { const v = draw('p', pool); expect(v).not.toBe(last); last = v; got.push(v) }
      expect(got.sort()).toEqual(pool)
    }
  })
})

describe('the manual', () => {
  const page = (foundIds: string[], unlocked = false, list = secrets) => manPage({
    lang: 'en', secrets: list, bug: text.bugs[0].en,
    found: (e) => (e.requiresUnlock ? unlocked : foundIds.includes(e.id)), unlocked: (e) => !!e.requiresUnlock && unlocked,
    text: { title: text.man.title, nameLine: text.man.nameLine, youNo: text.man.youNo, youYes: text.man.youYes, estopLocked: text.man.estopLocked, describe: (e) => (text.man as unknown as Record<string, { en: string }>)[e.command!]?.en ?? e.name.en },
  }).join('\n')
  it('with nothing found, names estop as locked and no other word at all', () => {
    const m = page([])
    expect(m).toContain('victim (not in sudoers)')
    expect(m).toContain('Earn it. Hint: sit through something.')
    for (const s of HIDDEN) {
      expect(m, s.command).not.toMatch(new RegExp(`^  ${s.command}\\b`, 'm'))
      expect(m, s.command).not.toContain(`${s.command}(1)`)
      expect(m).toContain(s.hints[0].en)
    }
    expect(m.match(/\(\?\?\)\(1\)/g)).toHaveLength(secrets.length)
  })
  it('lists what has been found, and the unlock changes who you are', () => {
    const m = page(['coffee'], true)
    expect(m).toContain('victim (sudoers)')
    expect(m).toContain('coffee(1)')
    expect(m).toContain('estop(1)')
    expect(m).toMatch(/^  coffee\s+flood the page/m)
    expect(m).not.toContain('cat(1)')
  })
  it('picks up a new entry with a command by itself', () => {
    const extra: SecretEntry = { ...secrets[0], id: 'konami', command: 'konami', hints: [{ en: 'A famous sequence.', ja: '有名な並び。' }, secrets[0].hints[1], secrets[0].hints[2]] }
    const list = [...secrets, extra]
    expect(page([], false, list)).toContain('A famous sequence.')
    expect(page(['konami'], false, list)).toContain('konami(1)')
    expect(resolve('sudo konami', { secrets: list, unlocked: () => true })).toMatchObject({ k: 'secret' })
    expect(complete('kon', ['konami']).value).toBe('konami')
  })
})

describe('registry fields', () => {
  it('every typed word is also a console command with a documented root version', () => {
    for (const s of SECRETS) {
      if (s.word) expect(s.command, s.id).toBe(s.word)
      if (s.command) {
        expect(s.command, s.id).toMatch(/^[a-z]+$/)
        expect(s.rootVariant?.description.length ?? 0, s.id).toBeGreaterThan(20)
      }
    }
    expect(new Set(COMMANDS).size).toBe(COMMANDS.length)
    expect(COMMANDS).toEqual(expect.arrayContaining(['coffee', 'roll', 'omae', 'cat', 'idris', 'cookie', 'moon', 'estop']))
    expect(COMMANDS).not.toContain('chaos')
    expect(COMMANDS).not.toContain('remixtest')
    expect(COMMANDS).not.toContain('bugtest')
  })
  it('only estop has to be unlocked, and it is the Survived the crawl achievement', () => {
    expect(secrets.filter((s) => s.requiresUnlock).map((s) => [s.id, s.command, s.name.en])).toEqual([['survived-crawl', 'estop', 'Survived the crawl']])
  })
  it('touch-only devices keep their 23: none of the keyboard achievements are counted, listed or hinted', () => {
    const phone = secretsFor(false)
    expect(totalFor(false)).toBe(23)
    expect(totalFor(true)).toBe(29)
    expect(SECRETS.filter((s) => s.keyboardOnly).map((s) => s.ach)).toEqual(['survived-crawl', 'root', 'sudomaster', 'snack', 'rootkit', 'killer'])
    for (const s of phone) for (const h of [...s.hints, s.solved, s.name]) expect(h.en.toLowerCase(), s.id).not.toContain('sudo')
    const all23 = phone.map((s) => s.ach)
    expect(nextToHint(all23, phone)).toBeUndefined()
    expect(lastLeft(all23.filter((a) => a !== 'cv'), phone)?.ach).toBe('cv')
    expect(foundFor(['moon', 'rootkit', 'snack'], false)).toEqual(['moon'])
    expect(foundFor(['moon', 'rootkit'], true)).toEqual(['moon', 'rootkit'])
  })
})

describe('the words of the console', () => {
  type L = { en: string; ja: string }
  const T = text as unknown as Record<string, L[] & Record<string, L>>
  const flat = (v: unknown, out: L[] = []): L[] => {
    if (v && typeof v === 'object') {
      const o = v as Record<string, unknown>
      if (typeof o.en === 'string') out.push(o as unknown as L)
      else Object.values(o).forEach((x) => flat(x, out))
    }
    return out
  }
  it('is marked draft, with the Japanese waiting for a native reader', () => {
    expect(text.draft).toBe(true)
    expect(text.jaReview).toBe('needs-native-review')
  })
  it('has enough of each kind, with both languages and no repeats', () => {
    const need: [string, number][] = [['errors', 10], ['refusals', 8], ['welcome', 6], ['bugs', 6], ['asides', 8]]
    for (const [k, n] of need) {
      expect(T[k].length, k).toBeGreaterThanOrEqual(n)
      expect(new Set(T[k].map((l) => l.en)).size, k).toBe(T[k].length)
    }
    for (const l of flat([text, usage])) { expect(l.en.trim().length).toBeGreaterThan(0); expect(l.ja.trim().length, l.en).toBeGreaterThan(0); expect(l.en + l.ja).not.toContain(EM_DASH) }
  })
  it('uses the exact lines asked for', () => {
    expect(text.welcome[0].en).toBe('Permissions console. Proceed if you are brave.')
    expect(text.refusals[0].en).toBe('victim is not in the sudoers file. This incident will be reported.')
    expect(text.asides[0].en).toBe('(It will not be. Probably.)')
    expect(text.exit[0].en).toBe('Logging out. The robot will miss you.')
    expect(text.estop.engaged.en).toBe('E-STOP engaged. All warnings halted. I was not done.')
    expect(text.teach.en).toBe('You typed that without permission. Bold. Type sudo first, and I will do it properly.')
    expect(text.sandwich.grant.en).toBe('Permission granted. Here is a sandwich. It is made of 8 bits.')
    expect(text.wipe.panic.en).toBe('Panic. I will start putting it back.')
  })
  it('nothing shown before a word is found gives that word away', () => {
    const quiet = [usage.help, usage.warn.gentle, usage.warn.firm, usage.warn.limit, usage.refusals, usage.more, usage.notEnough, usage.abort, [usage.closed, usage.interrupted, usage.sigh, usage.sighRobot, usage.kill.nothing, usage.kill.usage, usage.kill.noProcess], Object.values(usage.fake), usage.files.map((f) => f.text)]
    const pools = [...quiet, text.welcome, text.errors, text.warm, text.refusals, text.asides, text.bugs, text.exit, text.repeat, text.tease, Object.values(text.eggs), Object.entries(text.msg).filter(([k]) => k !== 'moonLocked' && k !== 'stuffed').map(([, v]) => v), [text.man.estopLocked, text.man.nameLine]]
    // "coffee", "cat" and the rest: as words of their own (idris.portfolio and Idris's own name are the site, not the secret)
    for (const l of pools.flatMap((p) => p as L[])) {
      for (const w of COMMANDS.filter((c) => c !== 'idris' && c !== 'estop')) expect(l.en.toLowerCase(), `${w}: ${l.en}`).not.toMatch(new RegExp(`\\b${w}s?\\b`))
    }
  })
})

describe('what sudo remembers', () => {
  const store = new Map<string, string>()
  const fresh = async () => {
    vi.resetModules()
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v) }, removeItem: (k: string) => { store.delete(k) } })
    vi.stubGlobal('document', { cookie: '' })
    return { sudo: await import('./state'), progress: await import('../achievementsStore'), code: await import('../progressCode') }
  }
  afterEach(() => { vi.unstubAllGlobals(); store.clear() })
  it('estop unlocks once, lasts, and survives a new Remix run', async () => {
    const a = await fresh()
    expect(a.sudo.estopUnlocked()).toBe(false)
    expect(a.sudo.unlockEstop()).toBe(true)
    expect(a.sudo.unlockEstop()).toBe(false)
    a.progress.resetProgress(); a.sudo.resetSudoRun()
    expect(a.sudo.estopUnlocked()).toBe(true)
    expect((await fresh()).sudo.estopUnlocked()).toBe(true)
  })
  it('the news about estop is due from the crawl until it has been closed, across reloads', async () => {
    const a = await fresh()
    expect(a.sudo.revealDue()).toBe(false)
    a.sudo.unlockEstop()
    expect(a.sudo.revealDue()).toBe(true)
    const b = await fresh() // the tab was shut on the questions
    expect(b.sudo.revealDue()).toBe(true)
    b.sudo.revealSeen()
    expect(b.sudo.revealDue()).toBe(false)
    expect(b.sudo.unlockEstop()).toBe(false) // another crawl: not news any more
    expect((await fresh()).sudo.revealDue()).toBe(false)
  })
  it('a save code brings the estop unlock to a fresh browser', async () => {
    const a = await fresh()
    const saved = a.code.saveCodeFor(['survived-crawl', 'moon'])
    expect(a.sudo.estopUnlocked()).toBe(false)
    const r = a.code.readSaveCode(saved)
    expect(r.ok).toBe(true)
    if (r.ok) a.progress.mergeFound(r.ids)
    expect(a.sudo.estopUnlocked()).toBe(true)
  })
  it('Root access comes with the third use, Sudo master with every hidden word', async () => {
    const { sudo } = await fresh()
    expect(sudo.noteSudoUse()).toEqual([])
    expect(sudo.noteSudoUse('coffee')).toEqual([])
    expect(sudo.noteSudoUse('coffee')).toEqual(['root'])
    const words = sudo.masterWords()
    expect(words).not.toContain('survived-crawl')
    expect(words).toHaveLength(7)
    let earned: string[] = []
    for (const w of words.slice(0, -1)) earned = sudo.noteSudoUse(w)
    if (!words.slice(0, -1).includes('coffee')) earned = sudo.noteSudoUse('coffee')
    expect(earned).toContain('root')
    expect(sudo.noteSudoUse(words.at(-1))).toEqual(['root', 'sudomaster'])
    sudo.resetSudoRun()
    expect(sudo.noteSudoUse('coffee')).toEqual([])
    expect(sudo.sudoEverUsed()).toBe(true)
  })
})
