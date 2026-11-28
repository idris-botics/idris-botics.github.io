// An effect is paid in installments while it is on screen. When the next one cannot be paid, it is stopped through its own abort
// (gags.ts). One that ends or is closed first is charged nothing more.
import { abortGag, isRunning, onGagsChange, type GagName } from '../gags'
import { presentTimeout } from '../presence'
import { TOKENS } from './config'

/** The first installment is already paid; this takes the rest. Returns a way to stop charging. */
export function chargeRest(name: GagName, step: number, spend: (amount: number) => boolean, ranOut: () => void, times: readonly number[] = TOKENS.STAGES_AT[name] ?? []): () => void {
  const timers: (() => void)[] = []
  let off = () => {}
  const stop = () => { timers.splice(0).forEach((cancel) => cancel()); off() }
  off = onGagsChange(() => { if (!isRunning(name)) stop() })
  for (const at of times) {
    // timed by the time the visitor is here: while they are away the effect waits, and so does its bill
    timers.push(presentTimeout(() => {
      if (!isRunning(name) || spend(step)) return
      stop()
      if (abortGag(name, 'tokens')) ranOut()
    }, at))
  }
  return stop
}
