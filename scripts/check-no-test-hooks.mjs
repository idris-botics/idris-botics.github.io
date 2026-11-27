// Fails if a published build still has a test shortcut that gives achievements. `npm run build` runs this, so CI cannot deploy one.
// The shortcuts exist only in `npm run dev` and `npm run build:e2e`.
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

const dist = process.argv[2] ?? 'dist'
const HOOKS = ['__award', 'portfolio:award', 'portfolio:repeat-event', 'portfolio:test-pace']
const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p] })
let bad = 0, scanned = 0
for (const f of walk(dist)) {
  if (!/\.(js|mjs|html)$/.test(f)) continue
  scanned++
  const text = readFileSync(f, 'utf8')
  for (const h of HOOKS) if (text.includes(h)) { console.error(`TEST HOOK "${h}" is in ${f}`); bad++ }
}
if (!scanned) { console.error(`nothing to check in ${dist}`); process.exit(1) }
if (!bad) console.log(`no test shortcuts in ${dist} (${scanned} files checked)`)
process.exit(bad ? 1 : 0)
