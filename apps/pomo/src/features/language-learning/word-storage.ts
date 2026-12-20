import {differenceBy, uniqBy} from 'es-toolkit/array'
import {createCollectionStorage} from '../value-storage'
import {z} from 'zod'

import type {LanguageLearningLanguage} from './schema'
import type {LanguageLearningStorageOptions} from './storage'
import {
  type LanguageLearningWord,
  languageLearningWordSchema,
  normalizeLanguageLearningWordUnicodeValue,
} from './word-schema'

export const LANGUAGE_LEARNING_WORDS_STORAGE_KEY = 'pomo:language-learning:words:v1'
export const LANGUAGE_LEARNING_WORDS_CHANGED_EVENT = 'pomo:language-learning:words-changed'
const storedWordsSchema = z.array(languageLearningWordSchema).readonly()
const normalizeLanguageLearningWordValue = (value: string): string => value.trim().toLowerCase()
const normalizeAppendedLanguageLearningWordValue = (value: string): string =>
  normalizeLanguageLearningWordUnicodeValue(normalizeLanguageLearningWordValue(value))

export interface AppendLanguageLearningWordsResult {
  readonly addedCount: number
  readonly skippedCount: number
}

const getCollectionStorage = (options?: LanguageLearningStorageOptions) =>
  createCollectionStorage({
    key: LANGUAGE_LEARNING_WORDS_STORAGE_KEY,
    onChange: () => {
      const events = options?.events ?? globalThis
      events.dispatchEvent(new CustomEvent(LANGUAGE_LEARNING_WORDS_CHANGED_EVENT))
    },
    parse: (value) => storedWordsSchema.parse(value),
    readFailureMessage: 'Failed to read language learning words.',
    storage: () => options?.storage ?? globalThis.localStorage,
  })

const deduplicateLanguageLearningWords = (
  values: ReadonlyArray<LanguageLearningWord>,
): ReadonlyArray<LanguageLearningWord> =>
  uniqBy(values, (word) => `${word.language}:${normalizeLanguageLearningWordValue(word.value)}`)

export const readLanguageLearningWords = (
  options?: LanguageLearningStorageOptions,
): ReadonlyArray<LanguageLearningWord> =>
  deduplicateLanguageLearningWords(getCollectionStorage(options).read())

const readWordsForUpdate = (options?: LanguageLearningStorageOptions) =>
  deduplicateLanguageLearningWords(getCollectionStorage(options).readForUpdate())

export const writeLanguageLearningWords = (
  values: ReadonlyArray<LanguageLearningWord>,
  options?: LanguageLearningStorageOptions,
): void => getCollectionStorage(options).write(deduplicateLanguageLearningWords(values))

export const appendLanguageLearningWords = (
  language: LanguageLearningLanguage,
  values: ReadonlyArray<string>,
  options?: LanguageLearningStorageOptions,
): AppendLanguageLearningWordsResult => {
  const storedWords = readWordsForUpdate(options)
  const existingValues = storedWords
    .filter((word) => word.language === language)
    .map((word) => word.value)
  const createdAt = new Date().toISOString()
  const newValues = differenceBy(
    uniqBy(
      values.map((value) => value.trim()).filter((value) => value.length > 0),
      normalizeAppendedLanguageLearningWordValue,
    ),
    existingValues,
    normalizeAppendedLanguageLearningWordValue,
  )
  const newWords = newValues.map(
    (value): LanguageLearningWord => ({createdAt, language, memorized: false, value, version: 1}),
  )

  if (newWords.length > 0) {
    writeLanguageLearningWords([...storedWords, ...newWords], options)
  }

  return {
    addedCount: newWords.length,
    skippedCount: values.length - newWords.length,
  }
}

export const deleteLanguageLearningWords = (
  language: LanguageLearningLanguage,
  values: ReadonlyArray<string>,
  options?: LanguageLearningStorageOptions,
): void => {
  const selectedValues = new Set(values.map(normalizeLanguageLearningWordValue))
  writeLanguageLearningWords(
    readWordsForUpdate(options).filter(
      (word) =>
        word.language !== language ||
        !selectedValues.has(normalizeLanguageLearningWordValue(word.value)),
    ),
    options,
  )
}

export const deleteLanguageLearningWord = (
  language: LanguageLearningLanguage,
  value: string,
  options?: LanguageLearningStorageOptions,
): void => deleteLanguageLearningWords(language, [value], options)

export interface SetLanguageLearningWordMemorizedOptions {
  readonly language: LanguageLearningLanguage
  readonly memorized: boolean
  readonly value: string
}

export interface SetLanguageLearningWordsMemorizedOptions {
  readonly language: LanguageLearningLanguage
  readonly memorized: boolean
  readonly values: ReadonlyArray<string>
}

export const setLanguageLearningWordsMemorized = (
  options: SetLanguageLearningWordsMemorizedOptions,
  storageOptions?: LanguageLearningStorageOptions,
): void => {
  const selectedValues = new Set(options.values.map(normalizeLanguageLearningWordValue))
  writeLanguageLearningWords(
    readWordsForUpdate(storageOptions).map((word) =>
      word.language === options.language &&
      selectedValues.has(normalizeLanguageLearningWordValue(word.value))
        ? {...word, memorized: options.memorized}
        : word,
    ),
    storageOptions,
  )
}

export const setLanguageLearningWordMemorized = (
  options: SetLanguageLearningWordMemorizedOptions,
  storageOptions?: LanguageLearningStorageOptions,
): void =>
  setLanguageLearningWordsMemorized(
    {
      language: options.language,
      memorized: options.memorized,
      values: [options.value],
    },
    storageOptions,
  )
