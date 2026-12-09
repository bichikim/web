import type {CommandField, CommandOption, CommandValues} from './command'

export interface CommandSuggestion extends CommandOption {
  readonly key: keyof CommandValues
  readonly group: string
}
const MAX_TARGET_OPTIONS = 12
const TARGET_GROUPS = new WeakMap<readonly CommandOption[], ReadonlyMap<string, string>>()
export const commandSuggestions = (
  fields: readonly CommandField[],
  text: string,
  targets: readonly CommandOption[],
): readonly CommandSuggestion[] => {
  let targetGroups = TARGET_GROUPS.get(targets)
  if (targetGroups === undefined) {
    targetGroups = new Map(targets.map((option) => [option.value, option.group ?? '대상']))
    TARGET_GROUPS.set(targets, targetGroups)
  }
  const query = text.trim()
  const groups = new Map<string, CommandSuggestion[]>()
  for (const field of fields) {
    for (const option of field.options) {
      if (option.label.includes(query)) {
        const group =
          option.group ??
          (field.key === 'target' ? targetGroups.get(option.value) : undefined) ??
          field.label
        const entries = groups.get(group) ?? []
        if (field.key !== 'target' || entries.length < MAX_TARGET_OPTIONS) {
          entries.push({...option, group, key: field.key})
          groups.set(group, entries)
        }
      }
    }
  }
  return [...groups.values()].flat()
}
