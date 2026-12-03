import {useTranslations} from './locale/use-translations'
import {createEffect, createSignal, createUniqueId, type JSX, on, onCleanup, Show} from 'solid-js'
import type {NavigationOptions} from './types'
import type {CodeLocation} from '../shared/contracts'
import {SFileResults} from './SFileResults'
import {SIcon} from './SIcon'
import {useFilePicker} from './use-file-picker'

interface SFilePickerProps {
  onOpen: (location: CodeLocation, options?: NavigationOptions) => void
  onFind?: (query: string) => void
  files?: string[]
  searchable?: boolean
  finding?: boolean
  busy?: boolean
  focusRequest?: number
  children?: JSX.Element
  actions?: JSX.Element
}

const navigateFiles = (event: KeyboardEvent, picker: ReturnType<typeof useFilePicker>): void => {
  if (event.isComposing) {
    return
  }
  switch (event.key) {
    case 'ArrowDown':
      event.preventDefault()
      picker.move(1)
      break
    case 'ArrowUp':
      event.preventDefault()
      picker.move(-1)
      break
  }
}

export const SFilePicker = (props: SFilePickerProps) => {
  const t = useTranslations()
  const anchor = `--file-picker-${createUniqueId()}`
  const [input, setInput] = createSignal<HTMLInputElement | null>(null)
  const [popup, setPopup] = createSignal<HTMLDivElement | null>(null)
  const picker = useFilePicker({
    busy: () => props.busy === true,
    files: () => props.files ?? [],
    finding: () => props.finding === true,
    onFind: (query) => props.onFind?.(query),
    onOpen: (location, options) => props.onOpen(location, options),
    searchable: () => props.searchable === true && props.onFind !== undefined,
  })
  createEffect(() => {
    const panel = popup()
    const form = panel?.closest('form') ?? null
    if (!picker.expanded() || panel === null || form === null) {
      return
    }
    panel.showPopover()
    const handleOutside = (event: PointerEvent): void => {
      if (event.target instanceof Node && !form.contains(event.target)) {
        picker.dismiss()
      }
    }
    const document = form.ownerDocument
    document.addEventListener('pointerdown', handleOutside, true)
    onCleanup(() => document.removeEventListener('pointerdown', handleOutside, true))
  })
  createEffect(
    on(
      () => props.focusRequest ?? 0,
      () => {
        const field = input()
        field?.focus()
        field?.select()
        picker.show()
      },
      {defer: true},
    ),
  )
  const handleSubmit = (event: SubmitEvent): void => {
    event.preventDefault()
    picker.submit()
  }
  const handleInput = (event: InputEvent & {currentTarget: HTMLInputElement}): void => {
    if (!event.isComposing) {
      picker.change(event.currentTarget.value)
    }
  }
  const handleComposition = (event: CompositionEvent & {currentTarget: HTMLInputElement}): void => {
    picker.change(event.currentTarget.value)
  }
  const handleFocusOut = (event: FocusEvent & {currentTarget: HTMLFormElement}): void => {
    const target = event.relatedTarget
    if (!(target instanceof Node) || !event.currentTarget.contains(target)) {
      picker.dismiss()
    }
  }
  const handleKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape' && !event.isComposing && picker.expanded()) {
      event.preventDefault()
      event.stopPropagation()
      picker.dismiss()
    }
  }
  return (
    <section
      class="flex shrink-0 items-center gap-2 px-4 pt-3 pb-2 [--icon-size:16px] [--toolbar-control-height:33px]"
      style={{'--file-picker-anchor': anchor}}
    >
      {props.children}
      <form
        class="contents"
        onFocusOut={handleFocusOut}
        onKeyDown={handleKeyDown}
        onSubmit={handleSubmit}
      >
        <div
          class="ui-field h-[var(--toolbar-control-height)] min-w-0 flex-1 rounded-pill px-4
            text-muted shadow-toolbar [anchor-name:var(--file-picker-anchor)]"
        >
          <SIcon name="search" />
          <input
            aria-activedescendant={
              picker.activePath() === null ? undefined : `file-result-${picker.activeIndex()}`
            }
            aria-autocomplete="list"
            aria-controls={picker.expanded() ? 'file-results' : undefined}
            aria-expanded={picker.expanded()}
            aria-label={t('파일 경로 또는 검색어')}
            class="h-full min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted"
            onCompositionEnd={handleComposition}
            onClick={picker.show}
            onFocus={picker.show}
            onInput={handleInput}
            onKeyDown={(event) => navigateFiles(event, picker)}
            placeholder={
              props.searchable ? t('파일 경로 또는 검색어…') : t('파일의 절대 경로 입력…')
            }
            ref={setInput}
            role="combobox"
            value={picker.query()}
          />
        </div>
        <button
          class="ui-primary h-[var(--toolbar-control-height)] py-0 shadow-toolbar"
          disabled={!picker.canSubmit()}
          type="submit"
        >
          {picker.input().kind === 'path' ? t('파일 열기') : t('검색')}
        </button>
        <Show when={picker.expanded()}>
          <div
            class="fixed m-0 rounded-panel border border-divider bg-canvas p-0 font-sans text-foreground shadow-panel
              [position-anchor:var(--file-picker-anchor)] [top:calc(anchor(bottom)+6px)]
              [left:anchor(left)] [right:auto] [bottom:auto] [width:anchor-size(width)]"
            popover="manual"
            ref={setPopup}
          >
            <SFileResults
              activeIndex={picker.activeIndex()}
              files={props.files ?? []}
              onChoose={picker.choose}
              pending={props.finding}
            />
          </div>
        </Show>
      </form>
      {props.actions}
    </section>
  )
}
