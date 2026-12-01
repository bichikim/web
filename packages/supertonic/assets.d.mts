import type {Plugin} from 'vite'

export function createVoiceAssets(cacheRoot?: string): {
  readonly prepareVoiceAssets: () => Promise<void>
  readonly voiceAssets: ReadonlyArray<{readonly dest: string; readonly src: string}>
  readonly voiceDirectory: string
  readonly voiceModelAssets: () => Plugin
  readonly voiceRuntime: string
}
