/**
 * Stops a video for good when its popup goes: paused, and its file let go, so no sound or download carries on. Done a tick later and only
 * if the element has really left the page (React's development mode takes effects down and puts them straight back).
 */
export function unloadWhenGone(v: HTMLVideoElement) {
  window.setTimeout(() => {
    if (v.isConnected) return
    v.pause()
    v.removeAttribute('src')
    for (const s of v.querySelectorAll('source')) s.remove()
    v.load()
  }, 0)
}
