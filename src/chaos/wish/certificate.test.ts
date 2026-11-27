import { describe, expect, it } from 'vitest'
import { CERT_H, CERT_W, certificateName, wrap } from './certificate'
import { sampleVoucher } from './voucher'

const width = (s: string) => s.length * 10

describe('the certificate picture', () => {
  it('is A4 on its side, and named by its code', () => {
    expect(CERT_W / CERT_H).toBeCloseTo(297 / 210, 1)
    expect(certificateName(sampleVoucher(new Date(2026, 10, 27)))).toBe('wish-certificate-WISH-20261127-TEST00.png')
  })
  it('wraps English between words and loses none', () => {
    const text = 'All achievements found. Idris now owes you one small wish. The robot witnessed it.'
    const lines = wrap(text, 300, width)
    expect(lines.length).toBeGreaterThan(2)
    for (const l of lines) expect(width(l)).toBeLessThanOrEqual(300)
    expect(lines.join(' ')).toBe(text)
  })
  it('wraps Japanese, which has no spaces, between letters', () => {
    const text = '実績をすべて見つけました。Idrisはあなたの小さな願いを1つ叶えることになりました。'
    const lines = wrap(text, 120, width)
    for (const l of lines) expect(width(l)).toBeLessThanOrEqual(120)
    expect(lines.join('')).toBe(text)
  })
})
