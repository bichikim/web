import type {NarrationField, NarrationIssue} from './types'
const MAXIMUM_QUOTE = 200
export const narrationFields = (value: unknown, path = ''): readonly NarrationField[] => {
  if (typeof value === 'string') {
    return /(?:^|\.)(?:title|story|text)$/u.test(path) ? [{path, text: value}] : []
  }
  if (value === null || typeof value !== 'object') {
    return []
  }
  return Object.entries(value).flatMap(([key, item]) =>
    narrationFields(item, path === '' ? key : `${path}.${key}`),
  )
}
const normalize = (text: string): string =>
  text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\p{P}\p{Z}\s]/gu, '')
export const narrationIssues = (fields: readonly NarrationField[]): readonly NarrationIssue[] => {
  const language: readonly NarrationIssue[] = fields
    .filter(
      ({text}) =>
        !/\p{Script=Hangul}/u.test(text) ||
        /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(text),
    )
    .map(({path, text}) => ({
      code: 'language',
      path,
      quote: text.slice(0, MAXIMUM_QUOTE),
      reason: '한국어 문장으로 작성한다.',
    }))
  const choices = fields.filter(({path}) => /^choices\.\d+\.text$/u.test(path))
  const duplicate: readonly NarrationIssue[] = choices.flatMap((field, index) =>
    choices.slice(0, index).some((other) => normalize(other.text) === normalize(field.text))
      ? [
          {
            code: 'duplicate-choice',
            path: field.path,
            quote: field.text.slice(0, MAXIMUM_QUOTE),
            reason: '같은 문장의 반복 대신 다른 판단을 제시한다.',
          },
        ]
      : [],
  )
  return [...language, ...duplicate]
}
