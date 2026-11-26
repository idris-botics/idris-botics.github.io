import { useEffect, useState } from 'react'
import Scout from '../../Scout'
import { sfx } from '../sfx'

// A pixel sandwich, exactly 8 pixels wide ("it is made of 8 bits"). It drops into the console, and the pet robot eats it badly:
// three lopsided bites, crumbs everywhere, and one corner it never reaches.
const ROWS = ['.BBBBBB.', 'BbbbbbbB', 'LLLLLLLL', 'RRyRRyRR', 'HHHHHHHH', 'BbbbbbbB', '.BBBBBB.']
const INK: Record<string, string> = { B: '#b9803f', b: '#f3d9a4', L: '#4f9d4a', R: '#e0503c', y: '#f2b441', H: '#e78d86' }
// which pixels each bite takes, from the right: ragged on purpose, and a thin end slice survives
const bitten = (x: number, y: number, bite: number) => bite > 0 && x >= [8, 6, 4, 2][bite] + (bite && y % 2 ? 1 : 0)

export default function Sandwich({ label, animate, onEaten }: { label: string; animate: boolean; onEaten: () => void }) {
  const [bite, setBite] = useState(animate ? 0 : 3)
  useEffect(() => {
    if (!animate) return
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduce) { const t = window.setTimeout(() => { setBite(3); onEaten() }, 600); return () => clearTimeout(t) }
    const ts = [900, 1350, 1800].map((ms, i) => window.setTimeout(() => { setBite(i + 1); sfx('chomp') }, ms))
    ts.push(window.setTimeout(() => { sfx('burp'); onEaten() }, 2300))
    return () => ts.forEach(clearTimeout)
    // the meal happens once: onEaten is stable
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [animate])
  const eating = animate && bite > 0 && bite < 3
  return (
    <div className={`sudo-snack${animate ? ' fresh' : ''}${eating ? ' eating' : ''}`}>
      <svg className="sudo-sandwich" viewBox="0 0 8 7" width="96" height="84" shapeRendering="crispEdges" role="img" aria-label={label}>
        {ROWS.flatMap((row, y) => [...row].map((c, x) => (c === '.' || bitten(x, y, bite) ? null : <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill={INK[c]} />)))}
      </svg>
      <span className="sudo-snack-bot" aria-hidden="true">
        <Scout size={72} pose={bite >= 3 ? 'love' : bite > 0 ? 'happy' : 'look'} />
        {bite > 0 && <span className="sudo-crumbs"><i /><i /><i /><i /><i /></span>}
      </span>
    </div>
  )
}
