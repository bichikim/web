import {For, type JSX, Show, untrack} from 'solid-js'
import type {useLibrary} from '../features/library'

interface SCharacterLibraryProps {
  readonly library: ReturnType<typeof useLibrary>
}

export const SCharacterLibrary = (props: SCharacterLibraryProps) => {
  const library = untrack(() => props.library)
  const handleFile: JSX.EventHandler<HTMLInputElement, Event> = (event) => {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (file !== undefined) {
      return library.importFile(file)
    }
  }
  return (
    <section class="grid gap-2" aria-label="캐릭터">
      <h3 class="m-0 text-sm font-semibold">캐릭터</h3>
      <div class="grid gap-1">
        <For each={library.characters()}>
          {(character) => (
            <div class="flex min-w-0 gap-1">
              <button
                type="button"
                aria-pressed={character.id === library.selected().id}
                class="companion-button min-w-0 flex-1 justify-start hover:bg-ui-hover
                  aria-pressed:bg-ui-selected aria-pressed:text-ui-accent"
                onClick={() => library.select(character.id)}
              >
                <span class="truncate">{character.name}</span>
              </button>
              <Show when={character.id !== 'ash'}>
                <button
                  type="button"
                  class="companion-button text-ui-danger"
                  aria-label={`${character.name} 삭제`}
                  onClick={() => library.remove(character.id)}
                >
                  삭제
                </button>
              </Show>
            </div>
          )}
        </For>
      </div>
      <label
        class="companion-button relative cursor-pointer border-dashed border-ui-border
          hover:bg-ui-hover focus-within:outline-solid focus-within:outline-2 focus-within:outline-ui-focus"
      >
        <input
          type="file"
          accept=".poffo,.json,application/octet-stream"
          disabled={library.importing()}
          class="absolute inset-0 size-full cursor-pointer opacity-0"
          onChange={handleFile}
        />
        {library.importing() ? '캐릭터 불러오는 중' : 'Poffo 파일 추가'}
      </label>
      <Show when={library.error()}>
        {(error) => (
          <p role="alert" class="m-0 text-sm text-ui-danger">
            {error()}
          </p>
        )}
      </Show>
    </section>
  )
}
