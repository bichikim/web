import {createEffect, createMemo, For, lazy, Loading, Show, untrack} from 'solid-js'
import {BALANCE} from '../game/balance'
import {MODULES} from '../game/catalog'
import {mothershipName} from '../game/mothership-fleet'
import {moduleSpace} from '../game/state'
import type {GameState, ModuleId} from '../game/types'
import type {MothershipView} from '../rendering/mothership-design'
import {shipDeckLayout} from '../rendering/ship-deck-layout'
import {SShipSection} from './SShipSection'
import {SShipSectionPicker} from './SShipSectionPicker'

const SShipPreview = lazy(() =>
  import('./SShipPreview').then((view) => ({default: view.SShipPreview})),
)
const VIEWS = {orbit: '3D 전체 보기', section: '단면 / 모듈 배치', side: '축 방향 측면'} as const
const VIEW_ORDER = ['orbit', 'side', 'section'] as const
export interface ShipDeckView {
  readonly mode: MothershipView
  readonly section?: number
}
const DEFAULT_VIEW: ShipDeckView = {mode: 'orbit'}

export interface SShipDeckProps {
  /** State of the mothership open in the base tab. */
  readonly state: GameState
  /** Module selected in the detail view. */
  readonly selection: string
  /** A request from the facility list to show an installation in cutaway. */
  readonly moduleToLocate?: {readonly id: string}
  /** Opens a module in the inspector when supplied. */
  readonly onSelect?: (id: ModuleId) => void
  readonly deckView: ShipDeckView | undefined
  readonly onViewChange: (view: ShipDeckView) => void
}

export const SShipDeck = (props: SShipDeckProps) => {
  const layout = createMemo(() => shipDeckLayout(props.state))
  const view = () => props.deckView ?? DEFAULT_VIEW
  const mode = () =>
    view().mode === 'section' && layout().sections.length === 0 ? 'orbit' : view().mode
  const activeSection = () => {
    const chosen = view().section
    return chosen !== undefined && chosen < layout().sections.length ? chosen : undefined
  }
  const section = () => layout().sections[activeSection() ?? 0]
  const selectSection = (index: number) => props.onViewChange({...view(), section: index})
  const locateModule = (id: string) => {
    const containsModule = (ring: NonNullable<ReturnType<typeof section>>) =>
      ring.modules.some((module) => module.id === id)
    const current = section()
    const target =
      current !== undefined && containsModule(current)
        ? current
        : layout().sections.find(containsModule)
    props.onViewChange({mode: 'section', section: target?.index ?? view().section})
  }
  createEffect(
    () => props.moduleToLocate,
    (request) => {
      if (request === undefined) {
        return
      }
      // Open the requested module once. Further section changes belong to the user.
      untrack(() => locateModule(request.id))
    },
  )
  const capacity = () => props.state.sections * BALANCE.moduleSectionSpace
  const used = () => moduleSpace(props.state)
  const status = () => {
    const ship = props.state.mothership
    return ship.kind === 'building' ? `건조 진행 ${ship.progress}/${ship.required}` : '모함 미건조'
  }
  return (
    <div class="h-full overflow-auto overscroll-contain px-4 py-4 sm:px-6">
      <Show
        when={props.state.mothership.kind === 'ready'}
        fallback={
          <div class="mx-auto max-w-4xl border border-line bg-deep p-4">
            <h2 class="m-0 text-base font-medium">고향 건조소 / {mothershipName(props.state)}</h2>
            <p class="mb-0 mt-2 text-sm text-signal">{status()}</p>
          </div>
        }
      >
        <div class="mx-auto max-w-4xl space-y-5">
          <header class="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <h2 class="m-0 text-lg font-medium text-paper">{mothershipName(props.state)}</h2>
            <span class="text-xs text-muted">
              모듈 공간{' '}
              <strong
                class={[
                  'ml-1 font-mono font-medium',
                  {'text-amber': used() > capacity(), 'text-signal': used() <= capacity()},
                ]}
              >
                {used().toLocaleString()} / {capacity()}
              </strong>
            </span>
          </header>
          <div class="space-y-2">
            <div class="flex flex-wrap items-center gap-x-4 gap-y-2">
              <div class="flex flex-wrap gap-1">
                <For each={VIEW_ORDER}>
                  {(option) => (
                    <button
                      type="button"
                      class="s-choice min-h-8 px-3 py-1 text-xs"
                      aria-pressed={mode() === option ? 'true' : 'false'}
                      disabled={option === 'section' && section() === undefined}
                      onClick={() => props.onViewChange({...view(), mode: option})}
                    >
                      {VIEWS[option]}
                    </button>
                  )}
                </For>
              </div>
              <Show when={section()}>
                {(current) => (
                  <SShipSectionPicker
                    count={layout().sections.length}
                    section={current()}
                    onSelect={selectSection}
                  />
                )}
              </Show>
            </div>
            <Loading fallback={<div class="h-80" />}>
              <SShipPreview
                label={VIEWS[mode()]}
                mode={mode()}
                sections={props.state.sections}
                selected={mode() === 'section' ? section()?.index : activeSection()}
                onSection={selectSection}
              >
                <Show when={mode() === 'section' && section()}>
                  {(current) => (
                    <SShipSection
                      section={current()}
                      state={props.state}
                      selection={props.selection}
                      onSelect={props.onSelect}
                    />
                  )}
                </Show>
              </SShipPreview>
            </Loading>
            <Show when={mode() === 'section' && layout().unplaced.length > 0}>
              <div class="flex flex-wrap gap-2">
                <For each={layout().unplaced}>
                  {(id) => (
                    <button
                      type="button"
                      class="s-choice px-3 py-2 text-xs"
                      aria-pressed={props.selection === id ? 'true' : 'false'}
                      onClick={() => props.onSelect?.(id)}
                    >
                      {MODULES[id].name}
                    </button>
                  )}
                </For>
              </div>
            </Show>
          </div>
        </div>
      </Show>
    </div>
  )
}
