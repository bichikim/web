import {validCommandNumber} from './valid-command-number'
import {commandTargets} from './command-targets'
import {SOrderEnergy} from './SOrderEnergy'
import {executeOrder} from '../game/orders'
import {isOrderReserved} from '../game/is-order-reserved'
import {SCommandParameters} from './SCommandParameters'
import {availableActions} from '../game/available-actions'
import {SWarpOptions} from './SWarpOptions'
import {updateCommand} from './update-command'
import {commandSelection} from './command-selection'
import {facilityHost, siteBuildings} from '../game/orbital-station'
import {SCommandTerminal} from './SCommandTerminal'
import {warpReach} from '../game/warp-reach'
import {createEffect, createMemo, createSignal, Show, untrack} from 'solid-js'
import type {JSX} from '@solidjs/web'
import {MODULES, RESOURCE_NAMES} from '../game/catalog'
import {MOTHERSHIP_BUILD} from '../game/departure'
import {type GameState, type ModuleId, type Order, RESOURCE_IDS, type SystemId} from '../game/types'
import {
  buildCommand,
  type CommandField,
  commandFields,
  type CommandValues,
  INITIAL_COMMAND,
  planetCommand,
  systemCommand,
  targetOptions,
  yardCommand,
} from './command'
export interface SCommandProps {
  readonly state: GameState
  readonly selection: string
  readonly selectionPart?: string
  readonly onQueue: (order: Order) => void
  readonly disabled?: boolean
  readonly deferred?: boolean
  readonly initialAction?: Order['type']
  readonly terminal?: boolean
  readonly selectionRevision?: number
  /** Optional controls shown beside command reservation. */
  readonly children?: JSX.Element
}
const TERMINAL_ROW = [
  'relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-1.5 gap-y-1',
  '[&>output]:col-span-full [&>output]:row-start-1 [&>output]:justify-self-end',
  'sm:flex sm:items-end sm:gap-2',
].join(' ')
const PARAMETER_ROW = 'grid grid-cols-2 items-end gap-2 md:flex md:flex-wrap'
const MOTHERSHIP_MATERIALS = RESOURCE_IDS.flatMap((resource) => {
  const amount = MOTHERSHIP_BUILD.cost[resource] ?? 0
  return amount > 0 ? [`${RESOURCE_NAMES[resource]} ${amount}`] : []
}).join(' · ')
const normalizeCommand = (
  values: CommandValues,
  fields: readonly CommandField[],
): CommandValues => {
  const corrections = Object.fromEntries(
    fields
      .filter(
        (field) =>
          field.key !== 'action' &&
          field.key !== 'target' &&
          field.options.length > 0 &&
          !field.options.some((option) => option.value === values[field.key]),
      )
      .map((field) => [field.key, field.options[0].value]),
  )
  return Object.keys(corrections).length > 0 ? {...values, ...corrections} : values
}
const commandAllowed = (state: GameState, order: Order): boolean =>
  !isOrderReserved(state, order) && executeOrder(state, order, 'preview').ok
const validDailyInputs = (fields: readonly CommandField[], values: CommandValues) =>
  fields.every(
    ({key, number}) => number?.unit !== 'daily' || validCommandNumber(number, values[key]),
  )
const parameterSelection = (props: SCommandProps, type: CommandValues['action']) => {
  if (props.terminal) {
    return undefined
  }
  const {selection} = props
  if (systemCommand(type) || planetCommand(type) || yardCommand(type)) {
    if (props.initialAction !== undefined) {
      return {target: selection.replace(/^star:/u, '')}
    }
    const options = targetOptions(props.state, type)
    return {
      target: options.find((entry) => entry.value === selection)?.value ?? options[0]?.value ?? '',
    }
  }
  if ((type === 'module' || type === 'dismantle-module') && selection in MODULES) {
    return {module: selection as ModuleId}
  }
}
const normalizeBuilding = (
  values: CommandValues,
  buildings: Readonly<ReturnType<typeof siteBuildings>>,
) => {
  const fallback = buildings[0]?.id ?? ''
  return values.building === fallback || buildings.some(({id}) => id === values.building)
    ? values
    : {...values, building: fallback}
}
export const SCommand = (props: SCommandProps) => {
  const submitLabel = () => (props.deferred ? '명령 등록' : '명령 시작')
  const initialAction = untrack(
    () =>
      props.initialAction ??
      (props.state.mothership.kind === 'ready' ? 'route' : INITIAL_COMMAND.action),
  )
  const [values, setValues] = createSignal(
    untrack(() => updateCommand(INITIAL_COMMAND, 'action', initialAction, props.state)),
  )
  const [terminalReady, setTerminalReady] = createSignal(false)
  const [force, setForce] = createSignal(false)
  const [sustainable, setSustainable] = createSignal(true)
  const action = createMemo(() => values().action)
  const target = createMemo(() => values().target)
  const fieldsFor = (current: CommandValues) =>
    commandFields(
      props.state,
      current,
      props.initialAction === undefined
        ? props.terminal && current.target !== ''
          ? availableActions(props.state, current.target)
          : undefined
        : [props.initialAction],
    )
  const fields = createMemo(() => fieldsFor(values()))
  const fieldsAfterChange = (key: keyof CommandValues, value: string) =>
    fieldsFor(updateCommand(values(), key, value, props.state))
  createEffect(fields, (currentFields) => {
    setValues((previous) => normalizeCommand(previous, currentFields))
  })
  const parameters = () =>
    fields().filter(
      ({key}) => props.initialAction === undefined || (key !== 'action' && key !== 'target'),
    )
  const reach = createMemo(() => warpReach(props.state, target() as SystemId))
  const warpBlocked = () => action() === 'warp' && target() !== '' && !reach().reachable
  createEffect(
    () => {
      if (props.terminal) {
        return undefined
      }
      const {options} = fields()[0]
      return options.some((entry) => entry.value === action()) ? undefined : options[0]?.value
    },
    (first) => {
      if (first !== undefined) {
        setValues((previous) => ({...previous, action: first as Order['type']}))
      }
    },
  )
  createEffect(
    () => {
      const id = target()
      const planet = facilityHost(props.state, id)
      return planet === undefined ? [] : siteBuildings(planet, id)
    },
    (buildings) => {
      setValues((previous) => normalizeBuilding(previous, buildings))
    },
  )
  createEffect(
    () => parameterSelection(props, action()),
    (updates) => {
      if (updates !== undefined) {
        setValues((previous) => ({...previous, ...updates}))
      }
    },
  )
  const update = (key: keyof CommandValues, value: string) =>
    setValues((previous) => updateCommand(previous, key, value, props.state))
  const order = createMemo(() => buildCommand(props.state, values(), force(), sustainable()))
  const valid = createMemo(
    () => validDailyInputs(fields(), values()) && commandAllowed(props.state, order()),
  )
  const handleSubmit = (event: SubmitEvent) => {
    event.preventDefault()
    if (!props.disabled && valid() && !warpBlocked() && (!props.terminal || terminalReady())) {
      props.onQueue(order())
    }
  }
  return (
    <form onSubmit={handleSubmit} class="flex flex-col gap-1">
      <Show when={action() === 'mothership' && (!props.terminal || terminalReady())}>
        <output class="s-stat self-end text-right text-xs text-muted">
          {MOTHERSHIP_MATERIALS}
        </output>
      </Show>
      <div class={props.terminal ? TERMINAL_ROW : PARAMETER_ROW}>
        <Show
          when={props.terminal}
          fallback={
            <SCommandParameters fields={parameters()} values={values()} onChange={update} />
          }
        >
          <SCommandTerminal
            targets={() => commandTargets(props.state)}
            selection={commandSelection(props.state, props.selection, props.selectionPart)}
            selectionRevision={props.selectionRevision}
            fields={fields()}
            fieldsAfterChange={fieldsAfterChange}
            values={values()}
            onChange={update}
            onReadyChange={setTerminalReady}
          />
        </Show>
        <Show when={!props.terminal || terminalReady() || action() === 'warp'}>
          <SOrderEnergy state={props.state} order={order()} />
        </Show>
        <button
          type="submit"
          aria-label={submitLabel()}
          class={[
            's-button min-h-8 border-signal py-1 text-xs text-signal',
            {'h-11 w-11 p-0 sm:h-auto sm:w-auto sm:px-3 sm:py-1': props.terminal},
          ]}
          disabled={
            props.disabled || !valid() || (props.terminal && !terminalReady()) || warpBlocked()
          }
        >
          <Show when={props.terminal}>
            <span class="text-base sm:hidden" aria-hidden="true">
              ✓
            </span>
          </Show>
          <span class={{'hidden items-center gap-2 sm:inline-flex': props.terminal}}>
            {submitLabel()} <span aria-hidden="true">↵</span>
          </span>
        </button>
        {props.children}
      </div>
      <Show when={action() === 'warp'}>
        <SWarpOptions force={force()} blocked={warpBlocked()} onChange={setForce} />
      </Show>
      <Show when={action() === 'send' && values().job !== 'survey'}>
        <label class="flex items-center gap-2 text-xs text-muted">
          <input
            type="checkbox"
            checked={sustainable()}
            onChange={(event) => setSustainable(event.currentTarget.checked)}
          />{' '}
          재생량 제한
        </label>
      </Show>
    </form>
  )
}
