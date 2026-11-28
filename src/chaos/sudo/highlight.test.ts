import { describe, expect, it } from 'vitest'
import { cut, paintCommand, paintOutput, paintPrompt, paintTyped, type Piece } from './highlight'
import { PROMPT } from './logic'

const text = (p: Piece[]) => p.map((x) => x.t).join('')
const tones = (p: Piece[]) => p.filter((x) => x.c).map((x) => `${x.c}:${x.t}`)

describe('terminal colours', () => {
  it('colours the prompt the way a shell does', () => {
    expect(tones(paintPrompt(PROMPT))).toEqual(['user:victim@idris.portfolio', 'path:~'])
    expect(text(paintPrompt(PROMPT))).toBe(PROMPT)
  })
  it('colours what was typed by its shape: sudo, the command, flags and the rest', () => {
    expect(tones(paintCommand('sudo kill -9 rick'))).toEqual(['sudo:sudo', 'cmd:kill', 'flag:-9', 'arg:rick'])
    expect(tones(paintCommand('sudo_coffee'))).toEqual(['sudo:sudo', 'cmd:coffee'])
    expect(tones(paintCommand('rm -rf /'))).toEqual(['cmd:rm', 'flag:-rf', 'arg:/'])
    expect(text(paintCommand('  make  me a   sandwich '))).toBe('  make  me a   sandwich ')
  })
  it('says whether a word exists only when given a verdict, so without one a real word and a made-up one look the same', () => {
    expect(paintCommand('coffee').map((p) => p.c)).toEqual(paintCommand('qwzzy').map((p) => p.c))
    expect(tones(paintCommand('whoami', 'ok'))).toEqual(['ok:whoami'])
    expect(tones(paintCommand('sudo banana', 'bad'))).toEqual(['sudo:sudo', 'bad:banana'])
  })
  it('keeps a typed line letter for letter', () => {
    for (const cmd of ['', 'ls -la', 'sudo !!', 'cat notes.txt']) expect(text(paintTyped(`${PROMPT} ${cmd}`, PROMPT)), cmd).toBe(`${PROMPT} ${cmd}`)
  })
  it('colours output as a terminal would, never changing a letter', () => {
    expect(tones(paintOutput('notes.txt   robot.cfg   coffee   estop', 'man', 'ls'))).toEqual(['exe:coffee', 'exe:estop'])
    expect(tones(paintOutput('bash: banana: command not found', 'out', 'notfound'))).toEqual(['dim:bash: ', 'bad:banana'])
    expect(tones(paintOutput('coffee: brewing... done (exit 0)', 'out'))).toEqual(['cmd:coffee:', 'ok:(exit 0)'])
    expect(tones(paintOutput('  1  sudo coffee\n  2  ls', 'man', 'history'))).toEqual(['dim:  1', 'sudo:sudo', 'cmd:coffee', 'dim:  2', 'cmd:ls'])
    expect(tones(paintOutput('  coffee   flood the page', 'row'))).toEqual(['exe:coffee'])
    expect(tones(paintOutput('  ______   Try typing a drink.', 'row'))).toEqual(['dim:______'])
    expect(tones(paintOutput('  coffee(1), (??)(1)', 'indent')), 'a word not found stays a plain blank').toEqual(['exe:coffee'])
    expect(tones(paintOutput('  coffee(1), cat(1)', 'indent'))).toEqual(['exe:coffee', 'exe:cat'])
    for (const [line, kind] of [['victim, 2 of 8 secrets found', 'man'], ['SIGKILL delivered to rick.mp4.', 'out'], ['SYNOPSIS', 'head']] as const) expect(text(paintOutput(line, kind)), line).toBe(line)
  })
  it('colours the commands the help text names, in either language', () => {
    const en = 'Built in: help, whoami, ls, history, clear, exit, man sudo. Typing sudo first is optional in here.'
    expect(tones(paintOutput(en, 'man', 'help'))).toEqual(['exe:help', 'exe:whoami', 'exe:ls', 'exe:history', 'exe:clear', 'exe:exit', 'exe:man sudo', 'exe:sudo'])
    expect(text(paintOutput(en, 'man', 'help'))).toBe(en)
    expect(tones(paintOutput('組み込み：help、whoami、ls。', 'man', 'help'))).toEqual(['exe:help', 'exe:whoami', 'exe:ls'])
    expect(tones(paintOutput('Tab completes what you already know. !! repeats.', 'man', 'help'))).toEqual(['exe:Tab', 'exe:!!'])
  })
  it('keeps its colours while a line types itself out', () => {
    const p = paintOutput('coffee: done (exit 0)', 'out')
    expect(cut(p, 4)).toEqual([{ t: 'coff', c: 'cmd' }])
    expect(text(cut(p, 12))).toBe('coffee: done')
    expect(text(cut(p, 999))).toBe('coffee: done (exit 0)')
  })
})
