import {createSignal, For, Show} from 'solid-js'
import {
  COMMANDER_ROLES,
  COMMANDER_ROLES_INFO,
  type CommanderOrder,
  type CommanderRole,
  commanderSites,
} from '../game/commanders'
import type {GameState} from '../game/types'
import {SSelect} from './SSelect'

interface SCommanderRosterProps {
  readonly state: GameState
  readonly onOrder?: (order: CommanderOrder) => void
}

export const SCommanderRoster = (props: SCommanderRosterProps) => {
  const [targets, setTargets] = createSignal<Partial<Record<CommanderRole, string>>>({})
  const options = () => commanderSites(props.state).map(({id, name}) => ({label: name, value: id}))
  const canEdit = () => props.onOrder !== undefined && props.state.phase !== 'lost'
  return (
    <section
      aria-label="지휘관"
      class="col-span-full row-start-2 min-h-0 overflow-auto px-4 py-4 sm:px-6"
    >
      <div class="mx-auto grid max-w-4xl gap-3 md:grid-cols-2">
        <For each={COMMANDER_ROLES}>
          {(role) => {
            const info = COMMANDER_ROLES_INFO[role]
            const commander = () => props.state.commanders?.find((entry) => entry.role === role)
            const selected = () => targets()[role] ?? commander()?.site ?? ''
            return (
              <section aria-label={info.name} class="min-h-28 border border-line bg-deep p-4">
                <h2 class="m-0 text-sm font-medium text-paper">{info.name}</h2>
                <p class="mb-3 mt-1 text-xs text-muted">{info.effect}</p>
                <Show
                  when={commander()}
                  fallback={
                    <button
                      type="button"
                      class="s-button min-h-8 px-3 text-xs"
                      disabled={!canEdit()}
                      onClick={() => props.onOrder?.({kind: 'recruit', role})}
                    >
                      지휘관 추가
                    </button>
                  }
                >
                  {(entry) => (
                    <>
                      <div class="mb-3 text-sm text-signal">
                        {entry().name}
                        <Show when={options().find(({value}) => value === entry().site)}>
                          {(site) => <span class="ml-2 text-xs text-muted">{site().label}</span>}
                        </Show>
                      </div>
                      <div class="flex flex-wrap items-center gap-2">
                        <SSelect
                          aria-label="거점"
                          containerClass="min-w-28 flex-1"
                          class="min-h-8 bg-panel py-1 text-xs"
                          options={options()}
                          placeholder="거점"
                          value={selected()}
                          disabled={!canEdit() || options().length === 0}
                          onChange={(site) => setTargets((current) => ({...current, [role]: site}))}
                        />
                        <button
                          type="button"
                          class="s-button min-h-8 px-3 text-xs"
                          disabled={
                            !canEdit() ||
                            selected() === entry().site ||
                            !options().some(({value}) => value === selected())
                          }
                          onClick={() => props.onOrder?.({kind: 'assign', role, site: selected()})}
                        >
                          배치
                        </button>
                        <button
                          type="button"
                          class="s-button min-h-8 px-3 text-xs"
                          disabled={!canEdit() || entry().site === null}
                          onClick={() => props.onOrder?.({kind: 'assign', role, site: null})}
                        >
                          배치 해제
                        </button>
                      </div>
                    </>
                  )}
                </Show>
              </section>
            )
          }}
        </For>
      </div>
    </section>
  )
}
