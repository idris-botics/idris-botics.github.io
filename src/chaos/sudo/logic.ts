// The sudo console's rules, with no DOM and no React, so they can be unit tested: how a typed line is read, what Tab completes,
// the command history, the "so close" check, and the man page. Everything about secrets comes from the registry entries passed in.
import type { SecretEntry } from '../secretsRegistry'
import type { GagName } from '../gags'

export const PROMPT = 'victim@idris.portfolio:~$'
export const MAX_LINES = 50
export const TYPE_MS = 25
export const TYPE_CAP_MS = 1000

/** The console's own commands are not advertised anywhere: no list of them, and Tab does not complete them. */
export type Builtin = 'help' | 'whoami' | 'ls' | 'history' | 'clear' | 'exit' | 'man'

export type Action =
  | { k: 'empty' }
  | { k: 'builtin'; name: Builtin }
  | { k: 'secret'; entry: SecretEntry }
  | { k: 'locked'; entry: SecretEntry; hadSudo: boolean }
  | { k: 'repeat' }
  | { k: 'sandwich' }
  | { k: 'wipe' }
  | { k: 'egg'; egg: string }
  | { k: 'file'; name: string }
  | { k: 'kill'; cmd: KillCmd; word: string; targets: Targets }
  | { k: 'unknown'; word: string; warm: boolean }

/** Lowercase, single spaces. */
const tidy = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim()
// a space, or a dash or underscore joined to a word (so "sudo -l" keeps its dash)
const SUDO_PREFIX = /^sudo(?: +|[_-]+(?=[a-z!:])|$)/

/** Splits "sudo coffee", "sudo_coffee" and "sudo-coffee" into the prefix and the rest. */
export function stripSudo(raw: string): { hadSudo: boolean; rest: string } {
  let rest = tidy(raw)
  let hadSudo = false
  while (SUDO_PREFIX.test(rest)) { rest = rest.replace(SUDO_PREFIX, ''); hadSudo = true }
  return { hadSudo, rest }
}

/**
 * The console was opened by typing "sudo" on the page, so whatever follows with a space, dash or underscore ("sudo estop") already
 * had its "sudo": it was typed on the page.
 */
export const joinPageSudo = (input: string): string => (/^[ _-]/.test(input) ? `sudo ${input.replace(/^[ _-]/, '').trimStart()}` : input)

// --- stopping effects ------------------------------------------------------------------------------------------------------------------------
// Unlisted, and only by name: there is no plain-English shortcut ("sudo close", "sudo kill popups").
export type KillCmd = 'kill' | 'killall' | 'pkill'
/** The effects meant; 'popups' is all of them; null is a name nobody answers to. */
export type Targets = GagName[] | 'popups' | null

const NAMES: Partial<Record<GagName, string[]>> = {
  rick: ['rick', 'rickroll', 'rick roll', 'astley'],
  cena: ['cena', 'john', 'johncena', 'john cena', 'jumpscare', 'jump scare', 'scare'],
  omae: ['omae', 'nani'],
  cat: ['cat', 'kitty', 'meow'],
  julien: ['julien', 'julian', 'king julien', 'king julian', 'madagascar', 'lemur', 'tell me'],
  flood: ['flood', 'coffee', 'brew'],
  summon: ['summon', 'idris', 'portrait'],
  cookie: ['cookie', 'cookies'],
  wipe: ['wipe'],
  moon: ['moon', 'gravity', 'pile'],
}
const VIDEOS: GagName[] = ['rick', 'cena', 'omae', 'cat', 'julien']

/** `kill rick`, `kill -9 rick`, `killall video`, `pkill -f popup`. Null: not one of these commands. `rest` is already tidied. */
export function readKill(rest: string): Extract<Action, { k: 'kill' }> | null {
  const m = /^(kill|killall|pkill)(?: (.*))?$/.exec(rest)
  if (!m) return null
  const cmd = m[1] as KillCmd
  const args = (m[2] ?? '').split(' ').filter(Boolean)
  while (args[0]?.startsWith('-')) args.shift() // -9, -f, -SIGKILL: all the same here
  const word = args.join(' ')
  if (!word) return { k: 'kill', cmd, word: '', targets: null }
  const key = word.replace(/\.(mp4|webm|exe|sh)$/, '').replace(/[_-]+/g, ' ')
  if (cmd === 'pkill' && /^pop ?ups?$/.test(key)) return { k: 'kill', cmd, word, targets: 'popups' }
  if (cmd === 'killall' && /^videos?$/.test(key)) return { k: 'kill', cmd, word, targets: VIDEOS }
  const hit = (Object.keys(NAMES) as GagName[]).filter((g) => NAMES[g]!.includes(key))
  return { k: 'kill', cmd, word, targets: hit.length ? hit : null }
}

const EGGS: Record<string, string> = {
  top: 'top', htop: 'htop', ps: 'ps', df: 'df', du: 'du', free: 'free', curl: 'curl', wget: 'wget', ssh: 'ssh', grep: 'grep', mkdir: 'mkdir',
  touch: 'touch', rm: 'rm', tail: 'tail', head: 'head', which: 'which',
  hello: 'hello', hi: 'hello', hey: 'hello', please: 'please', su: 'su', 'su root': 'su', 'su -': 'su', pwd: 'pwd', cd: 'cd',
  vim: 'vim', vi: 'vim', nano: 'vim', emacs: 'vim', ':q': 'quitvim', ':wq': 'quitvim', ':q!': 'quitvim', ping: 'ping',
  reboot: 'reboot', shutdown: 'reboot', poweroff: 'reboot', 'shutdown now': 'reboot', uname: 'uname', 'uname -a': 'uname', date: 'date',
  echo: 'echo', make: 'make', git: 'git', chmod: 'chmod', man: 'man', hire: 'hire', 'hire idris': 'hire', contact: 'hire', email: 'hire',
  cv: 'cv', resume: 'cv', '42': 'fortytwo', apt: 'apt', 'apt update': 'apt', 'apt-get': 'apt', 'apt upgrade': 'apt',
}
/** A word followed by anything still gets its reply: "ping google", "git status", "echo hi". */
const EGG_WITH_ARGS = new Set(['cd', 'ping', 'echo', 'git', 'chmod', 'vim', 'vi', 'nano', 'apt', 'apt-get', 'uname', 'man', 'top', 'htop', 'ps', 'df', 'du', 'free', 'curl', 'wget', 'ssh', 'grep', 'mkdir', 'touch', 'rm', 'tail', 'head', 'which'])
export const EGG_KEYS = Object.keys(EGGS)

/** Edit distance, where swapping two neighbouring letters counts as one slip. */
export function distance(a: string, b: string): number {
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...new Array<number>(b.length).fill(0)])
  for (let j = 0; j <= b.length; j++) d[0][j] = j
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1)
    }
  }
  return d[a.length][b.length]
}
export const closeTo = (word: string, target: string): boolean => {
  if (word === target || word.length < 2) return false
  return distance(word, target) <= (target.length >= 6 ? 2 : 1)
}

export type Context = { secrets: SecretEntry[]; unlocked: (e: SecretEntry) => boolean }

/** Reads one line typed in the console. Inside it the "sudo " prefix is optional, except for a command that has to be unlocked. */
export function resolve(raw: string, ctx: Context): Action {
  const { hadSudo, rest } = stripSudo(raw)
  if (!rest) return hadSudo ? { k: 'builtin', name: 'help' } : { k: 'empty' }
  if (rest === '!!') return { k: 'repeat' }
  if (rest === '-l' || rest === 'man sudo') return { k: 'builtin', name: 'man' }
  if (/^rm -(rf|fr) (\/|\*|\/\*)$/.test(rest)) return { k: 'wipe' }
  const words = rest.replace(/[_-]+/g, ' ')
  if (/^make (me )?a sandwich$/.test(words)) return { k: 'sandwich' }
  if (rest === 'help' || rest === 'whoami' || rest === 'ls' || rest === 'history' || rest === 'clear' || rest === 'exit') return { k: 'builtin', name: rest }
  if (/^ls( -\w+)+$/.test(rest)) return { k: 'builtin', name: 'ls' }
  const kill = readKill(rest)
  if (kill) return kill
  const entry = ctx.secrets.find((s) => s.command === rest)
  if (entry) {
    if (entry.requiresUnlock && (!hadSudo || !ctx.unlocked(entry))) return { k: 'locked', entry, hadSudo }
    return { k: 'secret', entry }
  }
  // `cat` on its own is a hidden word; with something after it, it reads a file
  if (rest.startsWith('cat ')) return { k: 'file', name: rest.slice(4) }
  const head = rest.split(' ')[0]
  const egg = EGGS[rest] ?? (EGG_WITH_ARGS.has(head) ? EGGS[head] : undefined)
  if (egg) return { k: 'egg', egg }
  const warm = ctx.secrets.some((s) => !!s.command && closeTo(rest, s.command))
  return { k: 'unknown', word: rest, warm }
}

/**
 * Tab. `known` is the commands of secrets already found, and nothing else: an unfound word can never be completed or listed.
 * One match fills the line; several fill their common start and are listed.
 */
export function complete(input: string, known: readonly string[]): { value: string; options: string[] } {
  const m = /^(\s*sudo[ _-]+)?(.*)$/i.exec(input)
  const prefix = m?.[1] ?? ''
  const typed = (m?.[2] ?? '').toLowerCase()
  if (!typed.trim()) return { value: input, options: [] }
  const all = [...new Set<string>(known)]
  const options = all.filter((c) => c.startsWith(typed)).sort()
  if (!options.length) return { value: input, options: [] }
  let common = options[0]
  for (const o of options) while (!o.startsWith(common)) common = common.slice(0, -1)
  return { value: prefix + (options.length === 1 ? options[0] : common), options }
}

/** This visit's commands, for the up and down arrows and "!!". Nothing is stored. */
export function createHistory() {
  const items: string[] = []
  let at = 0
  return {
    push(line: string) { if (line.trim()) items.push(line.trim()); at = items.length },
    prev(): string | null { if (!items.length) return null; at = Math.max(0, at - 1); return items[at] },
    next(): string | null { if (!items.length) return null; at = Math.min(items.length, at + 1); return items[at] ?? '' },
    /** The last command that is not itself a repeat. */
    last(): string | null { for (let i = items.length - 1; i >= 0; i--) if (stripSudo(items[i]).rest !== '!!') return items[i]; return null },
    all: (): readonly string[] => items,
    rewind() { at = items.length },
  }
}

/** A shuffle bag: no line comes back until the whole pool has been used, and never twice in a row. */
export function createBags(rand: () => number = Math.random) {
  const bags = new Map<string, number[]>()
  const last = new Map<string, number>()
  return <T>(key: string, pool: readonly T[]): T => {
    let bag = bags.get(key)
    if (!bag?.length) {
      bag = pool.map((_, i) => i)
      for (let i = bag.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [bag[i], bag[j]] = [bag[j], bag[i]] }
      if (bag.length > 1 && bag[bag.length - 1] === last.get(key)) [bag[0], bag[bag.length - 1]] = [bag[bag.length - 1], bag[0]]
      bags.set(key, bag)
    }
    const i = bag.pop()!
    last.set(key, i)
    return pool[i]
  }
}

export const keepLast = <T>(lines: T[], n: number = MAX_LINES): T[] => (lines.length > n ? lines.slice(lines.length - n) : lines)
export const typeDuration = (text: string): number => Math.min(TYPE_CAP_MS, text.length * TYPE_MS)
export const typesInstantly = (text: string): boolean => text.length > 140 || text.includes('\n')

type L = { en: string; ja: string }
export type ManText = {
  title: L; nameLine: L; youNo: L; youYes: L; estopLocked: L
  describe: (e: SecretEntry) => string
}
/** The manual page. COMMANDS and SEE ALSO are built from the registry; a word not yet found is only a blank with its first riddle. */
export function manPage(o: { lang: 'en' | 'ja'; secrets: SecretEntry[]; found: (e: SecretEntry) => boolean; unlocked: (e: SecretEntry) => boolean; text: ManText; bug: string }): string[] {
  const { lang, text } = o
  const cmds = o.secrets.filter((s) => !!s.command)
  const isIn = cmds.some((s) => s.requiresUnlock && o.unlocked(s))
  const pad = (s: string) => s.padEnd(9)
  const rows = [...cmds].sort((a, b) => Number(!!b.requiresUnlock) - Number(!!a.requiresUnlock)).map((s) => {
    if (s.requiresUnlock) return `  ${pad(s.command!)}${o.unlocked(s) ? text.describe(s) : text.estopLocked[lang]}`
    return o.found(s) ? `  ${pad(s.command!)}${text.describe(s)}` : `  ${pad('______')}${s.hints[0][lang]}`
  })
  const see = cmds.map((s) => ((s.requiresUnlock ? o.unlocked(s) : o.found(s)) ? `${s.command}(1)` : '(??)(1)'))
  return [
    text.title[lang], '',
    'NAME', `  ${text.nameLine[lang]}`, '',
    'SYNOPSIS', '  sudo <command>', '',
    'YOU ARE', `  ${(isIn ? text.youYes : text.youNo)[lang]}`, '',
    'COMMANDS', ...rows, '',
    'BUGS', `  ${o.bug}`, '',
    'SEE ALSO', `  ${see.join(', ')}`,
  ]
}
