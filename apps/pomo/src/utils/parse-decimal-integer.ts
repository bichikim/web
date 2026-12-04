import {normalizePasteNumericInput} from '@winter-love/supertonic/normalize-paste-numeric-input'

export const parseDecimalInteger = (value: string): number | undefined => {
  const normalized = normalizePasteNumericInput(value).trim()
  if (!/^\+?\d+$/u.test(normalized)) {
    return undefined
  }
  const integer = Number(normalized)
  return Number.isSafeInteger(integer) ? integer : undefined
}
