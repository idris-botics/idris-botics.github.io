// Which devices get the sudo console: ones with a keyboard. No user-agent strings. While sudo is hidden (lab.ts) the answer is "none",
// so every visitor gets what a phone gets: 23 achievements, no console, no hint of one. Everything that is about the console asks here.
//   - a mouse-or-trackpad device: (hover: hover) and (pointer: fine)
//   - a tablet with a physical keyboard: touch first, but a real letter key arrives outside any text box (an on-screen keyboard only
//     appears inside one). Phone-sized screens never count, so phones behave exactly as before.
import { useSyncExternalStore } from 'react'
import { sudoOn } from '../lab'

export const FINE_POINTER = '(hover: hover) and (pointer: fine)'
const PHONE_SIDE = 600

let sawKeyboard = false
const subs = new Set<() => void>()

const finePointer = () => typeof matchMedia === 'function' && matchMedia(FINE_POINTER).matches
export const isKeyboardDevice = (): boolean => sudoOn() && (sawKeyboard || finePointer())

if (typeof window !== 'undefined') {
  window.addEventListener('keydown', (e: KeyboardEvent) => {
    if (sawKeyboard || !e.isTrusted || e.key.length !== 1 || !/^Key[A-Z]$/.test(e.code)) return
    if (Math.min(screen.width, screen.height) < PHONE_SIDE) return
    if ((e.target as HTMLElement | null)?.closest?.('input, textarea, select, [contenteditable]')) return
    sawKeyboard = true
    subs.forEach((f) => f())
  }, true)
}

const subscribe = (f: () => void) => {
  subs.add(f)
  const mq = typeof matchMedia === 'function' ? matchMedia(FINE_POINTER) : null
  mq?.addEventListener('change', f)
  return () => { subs.delete(f); mq?.removeEventListener('change', f) }
}
export const useKeyboardDevice = (): boolean => useSyncExternalStore(subscribe, isKeyboardDevice, () => false)
