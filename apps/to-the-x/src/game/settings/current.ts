import custom from './custom.json'
import {resolveSettings} from './resolve-settings'
const resolved = resolveSettings(custom)
if (!resolved.ok) {
  throw new Error(`Invalid game settings: ${JSON.stringify(resolved.issues)}`)
}
/** One immutable preset per application build; no mutable process-wide preset switching. */
export const SETTINGS = resolved.settings
