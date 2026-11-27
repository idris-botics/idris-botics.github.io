// What sudo remembers on this device: whether estop has been earned, and what has been run through sudo (for "Root access" and
// "Sudo master"). The achievements themselves stay in achievementsStore; nothing here is ever sent anywhere.
import { foundIds } from '../achievementsStore'
import { commandSecrets } from '../secretsRegistry'

export const SUDO_KEY = 'chaos-sudo'
export const ROOT_USES = 3

type Saved = { estop: boolean; used: number; words: string[]; reveal: boolean }
const blank = (): Saved => ({ estop: false, used: 0, words: [], reveal: false })

function load(): Saved {
  try {
    const s = JSON.parse(localStorage.getItem(SUDO_KEY) ?? 'null') as Partial<Saved> | null
    if (!s || typeof s !== 'object') return blank()
    return {
      estop: s.estop === true,
      used: typeof s.used === 'number' && s.used > 0 ? Math.floor(s.used) : 0,
      words: Array.isArray(s.words) ? s.words.filter((w): w is string => typeof w === 'string') : [],
      reveal: s.reveal === true,
    }
  } catch { return blank() }
}
let saved = load()
const save = () => { try { localStorage.setItem(SUDO_KEY, JSON.stringify(saved)) } catch { /* storage can be blocked */ } }

/** Earned on this device, or carried here by a save code. It survives a new Remix run. */
export const estopUnlocked = (): boolean => saved.estop || foundIds().includes('survived-crawl')
/** The visitor got to the end of the crawl. True only the first time: the news is then due until it has been closed. */
export function unlockEstop(): boolean {
  const first = !estopUnlocked()
  if (!saved.estop) { saved = { ...saved, estop: true, reveal: saved.reveal || first }; save() }
  return first
}
/** The reveal has not been closed yet: it is told inside Chaos, after the questions, however many visits that takes. */
export const revealDue = (): boolean => saved.reveal
export function revealSeen() { if (saved.reveal) { saved = { ...saved, reveal: false }; save() } }

export const sudoEverUsed = (): boolean => saved.used > 0
/** The words that count for "Sudo master": every hidden word. estop is a skip, not a hidden word, so it does not. */
export const masterWords = (): string[] => commandSecrets().filter((s) => !s.requiresUnlock).map((s) => s.id)

/** One successful sudo command (`id` when it was a hidden word). Returns the achievements earned so far, for award() to sort out. */
export function noteSudoUse(id?: string): string[] {
  const words = id && !saved.words.includes(id) ? [...saved.words, id] : saved.words
  saved = { ...saved, used: saved.used + 1, words }
  save()
  const earned: string[] = []
  if (saved.used >= ROOT_USES) earned.push('root')
  if (masterWords().every((w) => saved.words.includes(w))) earned.push('sudomaster')
  return earned
}

/** A new Remix run starts the sudo counts again. estop stays earned. */
export function resetSudoRun() { saved = { ...saved, used: 0, words: [] }; save() }

/** For tests: read storage again. */
export function reloadSudo() { saved = load() }
