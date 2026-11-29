import type {SelectOption} from './select-types'

/** Finds the next enabled case-insensitive prefix match, wrapping at the end. */
export const findSelectMatch = (
  items: readonly SelectOption[],
  current: number,
  prefix: string,
) => {
  if (prefix === '') {
    return undefined
  }
  const normalized = prefix.toLocaleLowerCase()
  const repeated = [...normalized].every((character) => character === normalized[0])
  const query = repeated ? normalized[0] : normalized
  const matches = items.flatMap((option, index) =>
    !option.disabled && option.label.toLocaleLowerCase().startsWith(query) ? [index] : [],
  )
  return matches.find((index) => index > current) ?? matches[0]
}
