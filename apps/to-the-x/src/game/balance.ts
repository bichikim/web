import {SETTINGS} from './settings/current'
/** Legacy read-only aliases share the preset and the reactor conversion recipe. */
export const BALANCE = {
  ...SETTINGS.balance,
  reactorEnergy: SETTINGS.conversions.react.outputs.energy ?? 0,
  reactorSource: SETTINGS.conversions.react.inputs['energy-source'] ?? 0,
}
