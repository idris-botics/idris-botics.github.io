// What adds to the sudo console's usage balance: really using the site. Loaded only on a device that has the console. Nothing here is
// ever shown or announced, and nothing is sent anywhere.
//
//   - only what a person did: trusted events while the page is visible. A click made by a script counts for nothing.
//   - each thing pays once, ever (its "first"); seen again it pays a very little, within a limit (ledger.ts).
//   - scrolling pays nothing, and neither does time on the page.
import { onAchievementEarned } from '../achievementsStore'
import { commandSecrets } from '../secretsRegistry'
import { slugFromHash } from '../../route'
import { TOKENS } from './config'
import { earn, startMeter } from './meter'

/** A page change counts as the visitor's own when they pressed something this recently. */
const GESTURE_MS = 1500
const SECTION_IDS = new Set(['work', 'about', 'awards', 'path', 'beyond', 'contact'])

const visible = () => document.visibilityState === 'visible'
const here = () => slugFromHash() ?? 'home'
const indexIn = (selector: string, el: Element) => [...document.querySelectorAll(selector)].indexOf(el)

/** The tab, gallery, fold or reel this click used, if any, as an id that stays the same. */
function controlOf(el: Element): string | null {
  const tab = el.closest('.view-tabs [role="tab"]')
  if (tab) return `tab:${here()}:${[...tab.parentElement!.children].indexOf(tab)}`
  // a gallery counts once, however its pictures are turned
  const turned = el.closest('.spot-nav, .dots [role="tab"], .tile-gal button')
  if (turned) {
    const gallery = turned.closest('.gallery')
    if (gallery) return `gallery:${here()}:${indexIn('.gallery', gallery)}`
    const tile = turned.closest('.tile-gal')
    return tile ? `gallery:${here()}:tile${indexIn('.tile-gal', tile)}` : `gallery:${here()}:${turned.closest('section[id]')?.id ?? 'top'}`
  }
  const fold = el.closest('summary')
  if (fold) return `fold:${here()}:${indexIn('summary', fold)}`
  const reel = el.closest('.reel-btn')
  if (reel) return `reel:${reel.closest('section[id]')?.id ?? 'hero'}`
  return null
}

/** The section a click is in, or the one a link goes to. Passing it by scrolling is not a visit. */
function sectionOf(el: Element): string | null {
  const href = el.closest('a[href^="#"]')?.getAttribute('href')?.slice(1)
  if (href && SECTION_IDS.has(href)) return href
  const id = el.closest('main section[id]')?.id
  return id && SECTION_IDS.has(id) ? id : null
}

function listen(): () => void {
  let gesture = -Infinity
  let page = slugFromHash()
  let typed = ''
  const mine = (e: Event) => e.isTrusted && visible()

  const down = (e: Event) => { if (mine(e)) gesture = performance.now() }
  const click = (e: MouseEvent) => {
    if (!mine(e)) return
    gesture = performance.now()
    const el = e.target as Element | null
    if (!el?.closest || el.closest('.sudo-layer, .sudo-reveal')) return
    const section = sectionOf(el)
    if (section) earn(`section:${document.documentElement.dataset.mode ?? 'calm'}:${section}`, TOKENS.EARN.section)
    const control = controlOf(el)
    if (control) earn(control, TOKENS.EARN.control)
  }
  const key = (e: KeyboardEvent) => {
    if (!mine(e) || e.repeat) return
    gesture = performance.now()
    if (e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1 || document.documentElement.classList.contains('sudo-open')) return
    if ((e.target as HTMLElement | null)?.closest?.('input, textarea, select, [contenteditable]')) return
    typed = (typed + e.key.toLowerCase()).slice(-12)
    const word = commandSecrets().find((s) => !s.requiresUnlock && typed.endsWith(s.command!))
    if (word) { typed = ''; earn(`word:${word.command}`, TOKENS.EARN.word) }
  }
  // a project page opened (a card, a link, previous and next). The address is looked at after the app has had it
  const route = () => {
    const slug = slugFromHash()
    if (slug === page) return
    page = slug
    if (slug && visible() && performance.now() - gesture < GESTURE_MS) earn(`project:${slug}`, TOKENS.EARN.project)
  }
  const ROUTES = ['hashchange', 'popstate', 'portfolio:route'] as const
  addEventListener('pointerdown', down, true)
  addEventListener('click', click, true)
  addEventListener('keydown', key, true)
  for (const n of ROUTES) addEventListener(n, route)
  const off = onAchievementEarned((id) => earn(`ach:${id}`, TOKENS.EARN.achievement))
  return () => {
    off()
    removeEventListener('pointerdown', down, true)
    removeEventListener('click', click, true)
    removeEventListener('keydown', key, true)
    for (const n of ROUTES) removeEventListener(n, route)
  }
}

export function startEarning(): () => void {
  let stop = () => {}
  let gone = false
  void startMeter().then(() => { if (!gone) stop = listen() })
  return () => { gone = true; stop() }
}
