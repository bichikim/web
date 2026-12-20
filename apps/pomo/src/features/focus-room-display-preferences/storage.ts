import {createTossWebStorageAdapter, readWebStorageJson} from 'src/utils/runtime-storage'
import {createAuthoritativePreferenceRepository} from '../authoritative-preference'
import {z} from 'zod'

import {DEFAULT_P_DISPLAY_PREFERENCES, type PDisplayPreferences} from './model'

export interface PDisplayPreferencesStorage {
  readonly usesTossStorage: () => boolean
  readonly readToss: (key: string) => Promise<unknown | null>
  readonly readWeb: (key: string) => unknown | null
  readonly writeToss: (key: string, value: unknown) => Promise<void>
  readonly writeWeb: (key: string, value: unknown) => void
}

export interface PDisplayPreferencesRepository {
  readonly read: () => Promise<PDisplayPreferences>
  readonly write: (preferences: PDisplayPreferences) => Promise<void>
}

export interface CreatePDisplayPreferencesRepositoryOptions {
  readonly storage: PDisplayPreferencesStorage
}

export const DISPLAY_PREFERENCES_STORAGE_KEY = 'pomo:focus-room-display-preferences:v1'
const storedVisibility = z.union([
  z.boolean(),
  z.enum(['true', 'false']).transform((value) => value === 'true'),
])
const displayPreferencesSchema = z.object({
  dialogueComposerVisible: storedVisibility.default(
    DEFAULT_P_DISPLAY_PREFERENCES.dialogueComposerVisible,
  ),
  featureRequestVisible: storedVisibility.default(true),
  memoryAssistVisible: storedVisibility.default(true),
  playerVisible: storedVisibility.default(true),
  pomodoroVisible: storedVisibility.default(true),
  toolsButtonVisible: storedVisibility.default(true),
  tourButtonVisible: storedVisibility.default(true),
})

export const parsePDisplayPreferences = (value: unknown): PDisplayPreferences | null => {
  const result = displayPreferencesSchema.safeParse(value)
  return result.success ? result.data : null
}

/** Creates the focus-room display preference policy over one storage boundary. */
export const createPDisplayPreferencesRepository = (
  options: CreatePDisplayPreferencesRepositoryOptions,
): PDisplayPreferencesRepository => {
  const {storage} = options

  const readWebPreferences = () =>
    parsePDisplayPreferences(storage.readWeb(DISPLAY_PREFERENCES_STORAGE_KEY))

  const writeWebPreferences = (preferences: PDisplayPreferences) => {
    try {
      storage.writeWeb(DISPLAY_PREFERENCES_STORAGE_KEY, preferences)
      return null
    } catch (error: unknown) {
      return error
    }
  }

  const repository = createAuthoritativePreferenceRepository({
    defaultValue: DEFAULT_P_DISPLAY_PREFERENCES,
    readFailureMessage: 'Failed to read focus-room display preferences.',
    storage: {
      isNative: () => storage.usesTossStorage(),
      readNative: async () =>
        parsePDisplayPreferences(await storage.readToss(DISPLAY_PREFERENCES_STORAGE_KEY)),
      readWeb: readWebPreferences,
      writeNative: (value) => storage.writeToss(DISPLAY_PREFERENCES_STORAGE_KEY, value),
      writeWeb: writeWebPreferences,
    },
    writeFailureMessage: 'Failed to persist focus-room display preferences.',
  })
  const read = () => repository.read()
  const write = async (value: PDisplayPreferences): Promise<void> => {
    const snapshot = displayPreferencesSchema.parse(value)
    await repository.write(snapshot)
  }

  return {read, write}
}

const runtimeRepository = createPDisplayPreferencesRepository({
  storage: {
    ...createTossWebStorageAdapter(),
  },
})

/** Reads focus-room display preferences from storage for the current runtime. */
export const readPDisplayPreferences = () => runtimeRepository.read()

/** Reads the latest desktop preference during synchronous webview teardown. */
export const readWebPDisplayPreferences = () =>
  readWebStorageJson(DISPLAY_PREFERENCES_STORAGE_KEY, parsePDisplayPreferences)

/** Persists focus-room display preferences until the host app or browser data is removed. */
export const writePDisplayPreferences = (preferences: PDisplayPreferences) =>
  runtimeRepository.write(preferences)
