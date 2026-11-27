// The only thing on screen that shows the usage limit: a thin bar under the console's title bar. A percentage, never a count.
import { useEffect, useState } from 'react'
import usage from '../../content/jokes/usage.json'
import { onMeter, usedNow } from '../tokens/meter'

export default function Meter({ lang }: { lang: 'en' | 'ja' }) {
  const [used, setUsed] = useState(usedNow)
  useEffect(() => {
    const read = () => setUsed(usedNow())
    read()
    const off = onMeter(read) // paid, or earned somewhere else on the page
    const id = window.setInterval(read, 5000) // and what comes back by the clock
    return () => { off(); clearInterval(id) }
  }, [])
  const text = usage.meter.text[lang].replace('{n}', String(used))
  return (
    <div className="sudo-use" data-level={used >= 80 ? 'high' : used >= 50 ? 'mid' : 'low'}>
      <span aria-hidden="true">{text}</span>
      <div className="sudo-use-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={used} aria-valuetext={text} aria-label={usage.meter.label[lang]}>
        <i style={{ transform: `scaleX(${used / 100})` }} />
      </div>
    </div>
  )
}
