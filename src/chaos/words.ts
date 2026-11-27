// Where a hidden word can come from. With the sudo console on (lab.ts), it counts only when the site types it for the visitor: the console
// (on a computer), the command box (on a phone, which has no console), the hint robot's "Do it for me", and Chaos's own events. Typed
// straight onto the page it does nothing, and the console says so (sudo/Sudo.tsx). While sudo is hidden, typing works as it always did.
// The site's key presses are made by script; a person's are "trusted".
// The owner's testing words (remixtest, bugtest, votest, labreset, and chaos on the Calm side) are not hidden words.
import { sudoOn } from '../lab'

export const wordCounts = (e: KeyboardEvent): boolean => !sudoOn() || !e.isTrusted
