import {createEffect, createMemo, createSignal, Index, on, Show, useContext} from 'solid-js'
import {
  type SettingsBreadcrumb,
  SettingsNavigationContext,
} from '../../features/settings-navigation'
import {SSelect} from './SSelect'

interface BreadcrumbProps {
  readonly segment: SettingsBreadcrumb
  readonly index: number
  readonly onBack?: () => void
}

const Breadcrumb = (props: BreadcrumbProps) => {
  const navigation = useContext(SettingsNavigationContext)
  const [element, setElement] = createSignal<HTMLSpanElement | null>(null)
  const label = () =>
    props.segment.options.find((option) => option.value === props.segment.value)?.label ??
    props.segment.label
  const handleBack = () => {
    const back = props.onBack
    if (back !== undefined) {
      return navigation?.navigate(navigation.trail().slice(0, props.index + 1), back)
    }
  }
  const handleSelect = (value: string) => navigation?.select(props.segment, value)
  createEffect(
    on([() => props.segment.value, () => props.onBack], ([, back], previous) => {
      if (
        back === undefined &&
        (props.segment.onBack !== undefined || previous?.[1] !== undefined)
      ) {
        const current = element()
        current
          ?.querySelector<HTMLElement>('[role="combobox"], [aria-current="page"]')
          ?.focus({preventScroll: true})
        current?.scrollIntoView?.({block: 'nearest', inline: 'nearest'})
      }
    }),
  )
  return (
    <span ref={setElement} class="inline-flex min-w-0 max-w-full items-center">
      <Show when={props.onBack !== undefined}>
        <button
          type="button"
          aria-label={`${label()} 목록으로`}
          onClick={handleBack}
          class="min-h-9 min-w-0 cursor-pointer rounded-md border-0 bg-transparent px-2 py-1 text-[13px]
            text-ui-muted hover:bg-ui-hover hover:text-ui-text focus-visible:outline-solid
            focus-visible:outline-2 focus-visible:outline-ui-focus"
        >
          <span class="block truncate">{label()}</span>
        </button>
      </Show>
      <Show
        when={props.segment.options.length > 0}
        fallback={
          <Show when={props.onBack === undefined}>
            <span
              aria-current="page"
              tabindex={-1}
              class="inline-flex min-h-9 items-center px-2 text-base font-semibold"
            >
              {label()}
            </span>
          </Show>
        }
      >
        <SSelect
          label={props.segment.label}
          options={props.segment.options}
          value={props.segment.value}
          onChange={handleSelect}
          appearance={props.onBack === undefined ? 'breadcrumb' : 'breadcrumb-arrow'}
        />
      </Show>
    </span>
  )
}

export const SSettingsPath = (props: {readonly label?: string}) => {
  const navigation = useContext(SettingsNavigationContext)
  const trail = () => navigation?.trail() ?? []
  const actions = createMemo(
    () => trail().findLast((segment) => segment.actions !== undefined)?.actions,
  )
  return (
    <div class="flex min-w-0 flex-1 items-center gap-2">
      <nav aria-label={props.label ?? '설정 경로'} class="flex min-w-0 flex-1 items-center gap-1">
        <Show when={trail()[0]}>
          {(root) => (
            <span class="inline-flex shrink-0 items-center">
              <Breadcrumb segment={root()} index={0} onBack={trail()[1]?.onBack} />
            </span>
          )}
        </Show>
        <div class="flex min-w-0 items-center gap-1 overflow-x-auto [scrollbar-width:none]">
          <Index each={trail().slice(1)}>
            {(segment, index) => (
              <span class="inline-flex min-w-0 max-w-full shrink-0 items-center gap-1">
                <svg
                  aria-hidden="true"
                  viewBox="0 0 20 20"
                  class="h-3.5 w-3.5 shrink-0 fill-none stroke-current text-ui-muted [stroke-width:1.5]"
                >
                  <path d="m7.5 5 5 5-5 5" />
                </svg>
                <Breadcrumb
                  segment={segment()}
                  index={index + 1}
                  onBack={trail()[index + 2]?.onBack}
                />
              </span>
            )}
          </Index>
        </div>
      </nav>
      <Show when={actions()} keyed>
        {(render) => render()}
      </Show>
    </div>
  )
}
