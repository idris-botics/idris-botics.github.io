// What is still being worked on is hidden from visitors. Today that is everything to do with the sudo console (chaos/sudo): while it is
// hidden the site behaves as it did before it existed. The owner gets in with a private link, once per device (#lab=<key>, and #lab=off
// to leave). The key is not in this repository, only its SHA-256, so reading the code does not give it away. This keeps visitors out; it
// is not a vault, since the code for the hidden features is on the site all the same.
//
// TO SHOW SUDO TO EVERYBODY: set SUDO_FOR_EVERYONE to true.
export const SUDO_FOR_EVERYONE = false

const KEY_SHA256 = 'da79eca480a96292be75d29ccd2352f0c3f68342bb489c75a73030519bff8b82'
export const LAB_STORE = 'site-lab'

let open = false
/** npm run dev, the unit tests and npm run build:e2e: everything is on. */
const testBuild = (): boolean => import.meta.env.DEV || import.meta.env.MODE === 'e2e'

/** The owner's private link has been used on this device: test mode. */
export const labOn = (): boolean => open
export const sudoOn = (): boolean => SUDO_FOR_EVERYONE || open || testBuild()
/** The owner's own testing words (votest, labreset). */
export const ownerTools = (): boolean => open || testBuild()

export async function isKey(key: string): Promise<boolean> {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key))
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('') === KEY_SHA256
}

/**
 * Runs before the app is drawn and before analytics starts. The link's key is taken out of the address at once, so it is not left in the
 * address bar or the history and no page view can carry it (a # part is never sent to the server either).
 */
export async function openLab(): Promise<void> {
  const link = /^#lab=([a-z0-9-]+)$/i.exec(location.hash)?.[1]
  if (link) history.replaceState(null, '', location.pathname + location.search)
  // the link opened in a tab that already shows the site: start again, so that it is read from the top
  addEventListener('hashchange', () => { if (/^#lab=/i.test(location.hash)) location.reload() })
  try {
    if (link === 'off') { localStorage.removeItem(LAB_STORE); return }
    let kept: string | null = null
    try { kept = localStorage.getItem(LAB_STORE) } catch { /* storage can be blocked: the link still works for this visit */ }
    const key = link ?? kept
    if (!key || !(await isKey(key))) return
    open = true
    localStorage.setItem(LAB_STORE, key)
  } catch { /* no way to check it: stay a visitor */ }
}
