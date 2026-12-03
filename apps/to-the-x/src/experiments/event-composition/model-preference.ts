import {type ModelSelection, modelSelectionSchema} from './model-contract'
const KEY = 'to-the-x.experiments.event-composition.model'
export const readModelPreference = (): ModelSelection | null => {
  try {
    const saved = globalThis.localStorage.getItem(KEY)
    const parsed = modelSelectionSchema.safeParse(saved === null ? null : JSON.parse(saved))
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}
export const writeModelPreference = (selection: ModelSelection): void => {
  try {
    globalThis.localStorage.setItem(KEY, JSON.stringify(selection))
  } catch {
    // Storage restrictions must not prevent changing the active selection.
  }
}
