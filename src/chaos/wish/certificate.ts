// The wish certificate as a picture to keep: drawn here on a canvas, in the visitor's browser, at A4 landscape (150 dpi). Nothing is
// uploaded or fetched: the fonts are the site's own, already on the page.
import { WISH_TEXT as T, type Lang } from './text'
import { expired, isSample, readableDay, type Voucher } from './voucher'

export const CERT_W = 1754
export const CERT_H = 1240

const INK = '#26221f'
const PAPER = '#fff8ea'
const GOLD = '#b7862c'
const TEAL = '#9ed9cb'
const MUSTARD = '#f2b441'
const CORAL = '#ee6a4c'
const HEAD = "'Space Grotesk Variable', 'Noto Sans JP Variable', sans-serif"
const BODY = "'IBM Plex Sans', 'Noto Sans JP Variable', system-ui, sans-serif"
const MONO = "'IBM Plex Mono', 'Noto Sans JP Variable', ui-monospace, monospace"

export const certificateName = (v: Voucher): string => `wish-certificate-${v.code}.png`

/** Lines no wider than `max`. English breaks between words; Japanese, which has no spaces, between letters. */
export function wrap(text: string, max: number, widthOf: (s: string) => number): string[] {
  const parts = text.match(/[　-ヿ㐀-鿿＀-￯]|[^\s　-ヿ㐀-鿿＀-￯]+|\s+/g) ?? []
  const lines: string[] = []
  let line = ''
  for (const part of parts) {
    const next = line + part
    if (line.trim() && widthOf(next.trimEnd()) > max) { lines.push(line.trimEnd()); line = part.trimStart() } else line = next
  }
  if (line.trim()) lines.push(line.trimEnd())
  return lines
}

type Ctx = CanvasRenderingContext2D
function box(c: Ctx, x: number, y: number, w: number, h: number, r: number, fill?: string, stroke?: string, width = 4) {
  c.beginPath(); c.roundRect(x, y, w, h, r)
  if (fill) { c.fillStyle = fill; c.fill() }
  if (stroke) { c.strokeStyle = stroke; c.lineWidth = width; c.stroke() }
}
function say(c: Ctx, text: string, x: number, y: number, font: string, colour = INK, align: CanvasTextAlign = 'center') {
  c.font = font; c.fillStyle = colour; c.textAlign = align; c.textBaseline = 'alphabetic'
  c.fillText(text, x, y)
}
/** Wrapped and centred; returns where the next line would go. */
function paragraph(c: Ctx, text: string, x: number, y: number, max: number, step: number, font: string, colour = INK): number {
  c.font = font
  for (const line of wrap(text, max, (s) => c.measureText(s).width)) { say(c, line, x, y, font, colour); y += step }
  return y
}
function stamp(c: Ctx, text: string, x: number, y: number, colour: string, turn: number) {
  c.save()
  c.translate(x, y); c.rotate((turn * Math.PI) / 180)
  c.font = `800 38px ${MONO}`
  const w = c.measureText(text.toUpperCase()).width + 56
  box(c, -w / 2, -42, w, 84, 14, undefined, colour, 6)
  box(c, -w / 2 + 11, -31, w - 22, 62, 8, undefined, colour, 3)
  say(c, text.toUpperCase(), 0, 13, `800 38px ${MONO}`, colour)
  c.restore()
}
/** The witness: the pet robot, saluting. */
function robot(c: Ctx, x: number, y: number) {
  c.save()
  c.translate(x, y)
  c.strokeStyle = INK; c.lineWidth = 6; c.lineCap = 'round'
  c.beginPath(); c.moveTo(0, -92); c.lineTo(0, -68); c.stroke()
  c.beginPath(); c.arc(0, -100, 11, 0, Math.PI * 2); c.fillStyle = MUSTARD; c.fill(); c.stroke()
  box(c, -68, -68, 136, 98, 30, '#f4efe4', INK, 6)
  box(c, -48, -48, 96, 52, 18, '#22305c')
  for (const dx of [-21, 21]) { c.beginPath(); c.arc(dx, -23, 12, 0, Math.PI * 2); c.fillStyle = '#8fe3ff'; c.fill() }
  box(c, -40, 36, 80, 58, 18, '#b9a2e8', INK, 6)
  c.beginPath(); c.moveTo(40, 52); c.lineTo(82, 14); c.lineTo(58, -20); c.stroke() // the salute
  c.beginPath(); c.moveTo(-40, 52); c.lineTo(-68, 82); c.stroke()
  c.restore()
}

export function drawCertificate(c: Ctx, v: Voucher, email: string, lang: Lang, now: Date = new Date()) {
  const mid = CERT_W / 2
  c.fillStyle = PAPER; c.fillRect(0, 0, CERT_W, CERT_H)
  box(c, 34, 34, CERT_W - 68, CERT_H - 68, 28, undefined, INK, 12)
  box(c, 62, 62, CERT_W - 124, CERT_H - 124, 14, undefined, GOLD, 5)
  box(c, 76, 76, CERT_W - 152, CERT_H - 152, 10, undefined, GOLD, 2)
  for (const [cx, cy] of [[69, 69], [CERT_W - 69, 69], [69, CERT_H - 69], [CERT_W - 69, CERT_H - 69]]) {
    c.save(); c.translate(cx, cy); c.rotate(Math.PI / 4)
    box(c, -22, -22, 44, 44, 6, MUSTARD, INK, 5)
    c.restore()
  }

  say(c, T.from[lang], mid, 170, `600 28px ${MONO}`, '#8a3300')
  say(c, T.kicker[lang], mid, 272, `700 ${lang === 'ja' ? 76 : 88}px ${HEAD}`)
  ;[CORAL, MUSTARD, TEAL].forEach((colour, i) => box(c, mid - 105 + i * 75, 308, 60, 12, 6, colour, INK, 3))

  let y = paragraph(c, T.text[lang], mid, 412, 1260, 66, `600 46px ${BODY}`)

  y = Math.max(y + 8, 560)
  c.setLineDash([16, 12])
  box(c, mid - 470, y, 940, 168, 18, '#fffdf6', INK, 4)
  c.setLineDash([])
  say(c, T.code[lang], mid, y + 50, `600 28px ${MONO}`, '#57504a')
  say(c, v.code, mid, y + 128, `700 66px ${MONO}`)
  y += 232
  for (const [label, day, x] of [[T.issued[lang], v.issued, mid - 260], [T.expires[lang], v.expires, mid + 260]] as const) {
    say(c, label, x, y, `600 26px ${MONO}`, '#57504a')
    say(c, readableDay(day, lang), x, y + 44, `600 36px ${BODY}`)
  }

  // the stamp on the left and the witness on the right sit above the claim line, which has the width to itself
  stamp(c, (v.clean ? T.clean : T.helped)[lang], 360, 912, v.clean ? '#17663f' : '#8a3300', -8)
  robot(c, CERT_W - 300, 876)
  c.beginPath(); c.moveTo(CERT_W - 480, 976); c.lineTo(CERT_W - 130, 976); c.strokeStyle = INK; c.lineWidth = 3; c.stroke()
  say(c, T.witness[lang], CERT_W - 305, 1010, `600 26px ${MONO}`, '#57504a')

  say(c, T.claimLine[lang].replace('{email}', email), mid, 1060, `700 36px ${BODY}`)
  paragraph(c, `${T.fine[lang]} ${T.limits[lang]}`, mid, 1115, 1500, 36, `500 25px ${BODY}`, '#57504a')

  // a sample or a run-out voucher says so across the whole sheet, so a saved copy can never pass for a good one
  const across = isSample(v) ? T.sample[lang] : expired(v, now) ? T.expired[lang] : ''
  if (across) {
    c.save()
    c.translate(mid, CERT_H / 2); c.rotate(-0.36)
    c.globalAlpha = 0.24
    say(c, across.toUpperCase(), 0, 60, `800 190px ${HEAD}`, '#a01818')
    c.restore()
  }
}

/** The picture as a PNG file. */
export async function certificatePng(v: Voucher, email: string, lang: Lang): Promise<Blob> {
  const words = [T.from, T.kicker, T.text, T.code, T.issued, T.expires, T.clean, T.helped, T.witness, T.claimLine, T.fine, T.limits, T.sample, T.expired].map((l) => l[lang]).join(' ') + v.code + email
  // a font is only on the canvas once it has been fetched for these very letters
  await Promise.all([`700 60px ${HEAD}`, `600 40px ${BODY}`, `700 40px ${BODY}`, `600 40px ${MONO}`, `700 40px ${MONO}`].map((f) => document.fonts?.load(f, words).catch(() => [])))
  const canvas = document.createElement('canvas')
  canvas.width = CERT_W; canvas.height = CERT_H
  const c = canvas.getContext('2d')
  if (!c) throw new Error('no canvas')
  drawCertificate(c, v, email, lang)
  return new Promise((done, failed) => canvas.toBlob((b) => (b ? done(b) : failed(new Error('no picture'))), 'image/png'))
}

/** Hands the file to the browser to keep. */
export function saveFile(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url; a.download = name
  document.body.appendChild(a); a.click(); a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
