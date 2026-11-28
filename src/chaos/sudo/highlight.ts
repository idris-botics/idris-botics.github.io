// Terminal colours for the console's lines. Pure: it turns a line into pieces, each with a tone (sudo.css, .sh-*).
//
// What was typed is coloured by its shape: the sudo, the command, its flags, the rest. Whether the command exists is said only by a
// `verdict`, which the console gives after Enter, and only to a line it really answered. Without one, a real word and a made-up one look
// the same, so the colours can never be used to guess the hidden words for free.
export type Tone = 'user' | 'path' | 'sudo' | 'cmd' | 'ok' | 'bad' | 'flag' | 'arg' | 'dim' | 'exe' | 'head'
export type Piece = { t: string; c?: Tone }
export type Verdict = 'ok' | 'bad'
/** What an output line is, where its colours depend on it. */
export type Paint = 'ls' | 'history' | 'notfound' | 'help'
/** The commands the help text names (and the keys it speaks of). */
const IN_HELP = /\b(?:man sudo|help|whoami|ls|history|clear|exit|sudo|Tab)\b|!!/g

/** `victim@idris.portfolio:~$`, the way a shell colours it. */
export function paintPrompt(prompt: string): Piece[] {
  const m = /^([^:]+)(:)([^$]*)(\$)$/.exec(prompt)
  return m ? [{ t: m[1], c: 'user' }, { t: m[2] }, { t: m[3], c: 'path' }, { t: m[4] }] : [{ t: prompt }]
}

/** The part after the prompt. */
export function paintCommand(typed: string, verdict?: Verdict): Piece[] {
  const out: Piece[] = []
  let named = false // the command word has been seen
  for (const word of typed.split(/(\s+)/)) {
    if (!word) continue
    if (/^\s+$/.test(word)) { out.push({ t: word }); continue }
    if (!named) {
      if (/^sudo$/i.test(word)) { out.push({ t: word, c: 'sudo' }); continue }
      const joined = /^(sudo)([_-]+)(.+)$/i.exec(word)
      if (joined) out.push({ t: joined[1], c: 'sudo' }, { t: joined[2] }, { t: joined[3], c: verdict ?? 'cmd' })
      else out.push({ t: word, c: verdict ?? 'cmd' })
      named = true
      continue
    }
    out.push({ t: word, c: word.startsWith('-') ? 'flag' : 'arg' })
  }
  return out
}

/** A whole line of the scrollback that was typed: prompt and command. */
export function paintTyped(line: string, prompt: string, verdict?: Verdict): Piece[] {
  if (!line.startsWith(prompt)) return [{ t: line }]
  const rest = line.slice(prompt.length)
  const gap = /^\s*/.exec(rest)![0]
  return [...paintPrompt(prompt), { t: gap }, ...paintCommand(rest.slice(gap.length), verdict)].filter((p) => p.t)
}

/** Splits `text` at every match of `re` (global), giving the matches a tone. */
function marked(text: string, re: RegExp, tone: Tone): Piece[] {
  const out: Piece[] = []
  let at = 0
  for (const m of text.matchAll(re)) {
    if (m.index > at) out.push({ t: text.slice(at, m.index) })
    out.push({ t: m[0], c: tone })
    at = m.index + m[0].length
  }
  if (at < text.length) out.push({ t: text.slice(at) })
  return out
}

/** A line the console printed. `kind` is the console's line kind (head, row, man, out ...). */
export function paintOutput(text: string, kind: string, paint?: Paint): Piece[] {
  // `ls --color`: what can be run stands out from the plain files
  if (paint === 'ls') return text.split(/(\s+)/).filter(Boolean).map((t): Piece => (/^\s+$/.test(t) || t.includes('.') ? { t } : { t, c: 'exe' }))
  if (paint === 'help') return marked(text, IN_HELP, 'exe')
  if (paint === 'history') {
    return text.split('\n').flatMap((row, i): Piece[] => {
      const m = /^(\s*\d+)(\s+)(.*)$/.exec(row)
      return [...(i ? [{ t: '\n' }] : []), ...(m ? [{ t: m[1], c: 'dim' as const }, { t: m[2] }, ...paintCommand(m[3])] : [{ t: row }])]
    })
  }
  if (paint === 'notfound') {
    const m = /^(bash: )(.*)(: command not found)$/.exec(text)
    if (m) return [{ t: m[1], c: 'dim' }, { t: m[2], c: 'bad' }, { t: m[3] }]
  }
  if (kind === 'head') return [{ t: text, c: 'head' }]
  // the manual's table: the command, or its blank, then what it does
  if (kind === 'row') {
    const m = /^(\s*)(\S+)(\s.*)$/s.exec(text)
    return m ? [{ t: m[1] }, { t: m[2], c: m[2].startsWith('_') ? 'dim' : 'exe' }, { t: m[3] }].filter((p) => p.t) as Piece[] : [{ t: text }]
  }
  // SEE ALSO: name(1)
  if (/\(1\)/.test(text) && /^\s*(?:\S+\(1\),?\s*)+$/.test(text)) return marked(text, /[a-z]+(?=\(1\))/g, 'exe')
  if (kind === 'out') {
    // "coffee: brewing... done (exit 0)": the name in front, and how it ended
    const name = /^[a-z][\w.-]*:/.exec(text)?.[0]
    const end = /\(exit \d+[^)]*\)$/.exec(text)?.[0]
    if (name || end) {
      const middle = text.slice(name?.length ?? 0, text.length - (end?.length ?? 0))
      return [...(name ? [{ t: name, c: 'cmd' as const }] : []), { t: middle }, ...(end ? [{ t: end, c: end.startsWith('(exit 0') ? ('ok' as const) : ('bad' as const) }] : [])].filter((p) => p.t)
    }
  }
  return [{ t: text }]
}

/** The first `n` letters, colours kept: what has been typed out so far. */
export function cut(pieces: Piece[], n: number): Piece[] {
  const out: Piece[] = []
  let left = n
  for (const p of pieces) {
    if (left <= 0) break
    out.push(p.t.length <= left ? p : { ...p, t: p.t.slice(0, left) })
    left -= p.t.length
  }
  return out
}
