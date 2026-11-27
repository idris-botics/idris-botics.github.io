// The owner's "labreset" (test mode only): this device goes back to a first visit as far as Chaos is concerned. Nobody else's anything is
// touched: progress lives in each visitor's own browser. The test link itself stays on.
import { forgetPace, progressWritesDone, resetProgress } from './achievementsStore'

export async function labReset() {
  forgetPace()
  resetProgress() // empties all three places
  await progressWritesDone()
  try { for (const k of ['chaos-sudo', 'chaos-remix', 'chaos-remix-runs', 'chaos-wish']) localStorage.removeItem(k) } catch { /* ignore */ }
  try { sessionStorage.clear() } catch { /* ignore */ }
  location.reload()
}
