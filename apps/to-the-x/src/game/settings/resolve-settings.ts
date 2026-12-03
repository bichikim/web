import defaults from './defaults.json'
import {type GameSettings, SETTINGS_SCHEMA} from './schema'
export interface SettingsIssue {
  readonly path: readonly (string | number)[]
  readonly code: string
}
export type SettingsResult =
  | {readonly ok: true; readonly settings: GameSettings}
  | {readonly ok: false; readonly issues: readonly SettingsIssue[]}
const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const merge = (base: unknown, patch: unknown): unknown => {
  if (!isObject(base) || !isObject(patch)) {
    return patch
  }
  return Object.fromEntries(
    [...new Set([...Object.keys(base), ...Object.keys(patch)])].map((key) => [
      key,
      Object.hasOwn(patch, key) ? merge(base[key], patch[key]) : base[key],
    ]),
  )
}
const freeze = (value: unknown): void => {
  if (typeof value === 'object' && value !== null) {
    Object.values(value).forEach(freeze)
    Object.freeze(value)
  }
}
/** Merges a partial JSON preset over defaults, rejects invalid values and returns an immutable copy. */
export const resolveSettings = (patch: unknown = {}): SettingsResult => {
  const result = SETTINGS_SCHEMA.safeParse(merge(defaults, patch))
  if (!result.success) {
    return {
      issues: result.error.issues.map((issue) => ({
        code: issue.code,
        path: issue.path.filter(
          (part): part is string | number => typeof part === 'string' || typeof part === 'number',
        ),
      })),
      ok: false,
    }
  }
  freeze(result.data)
  return {ok: true, settings: result.data}
}
