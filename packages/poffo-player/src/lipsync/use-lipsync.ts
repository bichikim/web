import {frameValues} from './frame-values'
import {type Accessor, createEffect, createMemo, onCleanup} from 'solid-js'
import type {Player} from '@winter-love/puppet/player'
import {DEFAULT_POFFO_LIPSYNC, LIP_SYNC_SHAPES, type PoffoLipSync} from './settings'
import type {TrackingParameter} from '../tracking/types'
import {type LipSyncFrame, type SubscribeLipSync, subscribeLocalLipSync} from './channel'
import {lipSyncValue, resolveLipSyncParameter} from './parameters'
import {mouthPairValues, resolveMouthPair} from './mouth-pair'

export interface UseLipSyncProps {
  readonly subscribe?: SubscribeLipSync | undefined
  readonly widgetId: Accessor<string | undefined>
  readonly options: Accessor<PoffoLipSync | undefined>
  readonly player: Accessor<Player | null>
  readonly parameters: Accessor<readonly TrackingParameter[]>
}
/** Applies independent mouth poses, releasing only its own overrides on rebind or cancellation. */
export const useLipSync = (props: UseLipSyncProps) => {
  const settings = createMemo(
    () => {
      const options = props.options()
      return options === undefined
        ? undefined
        : {...options, gain: options.gain ?? DEFAULT_POFFO_LIPSYNC.gain}
    },
    undefined,
    {equals: (first, second) => JSON.stringify(first) === JSON.stringify(second)},
  )
  createEffect(() => {
    const id = props.widgetId()
    const options = settings()
    const player = props.player()
    const parameters = props.parameters()
    if (id === undefined || options === undefined || options.source === 'off' || player === null) {
      return
    }
    const primary = LIP_SYNC_SHAPES.flatMap((shape) => {
      const binding = options.shapes?.[shape] ?? {}
      const parameter = resolveLipSyncParameter(parameters, binding.parameterId, shape)
      return parameter === undefined ? [] : [{binding, parameter, shape}]
    })
    const additional = LIP_SYNC_SHAPES.flatMap((shape) => {
      const binding = options.shapes?.[shape]?.additionalParameter
      if (binding === undefined) {
        return []
      }
      const parameter = parameters.find(({id}) => id === binding.parameterId)
      return parameter === undefined ? [] : [{amount: binding.amount, binding, parameter, shape}]
    })
    const connections = [...primary, ...additional]
    const pair = resolveMouthPair(parameters)
    const automatic = LIP_SYNC_SHAPES.filter(
      (shape) =>
        options.shapes?.[shape]?.parameterId === undefined &&
        !primary.some((connection) => connection.shape === shape),
    )
    const paired = pair !== undefined && automatic.length > 0 ? pair : undefined
    if (connections.length === 0 && paired === undefined) {
      return
    }
    const resting = {
      ...(paired === undefined ? {} : mouthPairValues(paired, null, 0, {})),
      ...Object.fromEntries(
        connections.map(({binding, parameter}) => [
          parameter.id,
          lipSyncValue(parameter, 0, binding),
        ]),
      ),
    }
    let disposed = false
    let stop: (() => void) | undefined
    let request = 0
    let pending: LipSyncFrame | null = null
    let applied = resting
    let formOrigin: number | undefined
    const draw = () => {
      request = 0
      if (disposed) {
        return
      }
      const motion = pending?.motion
      if (motion?.phase === 'hold' || motion?.phase === 'release') {
        formOrigin ??= paired === undefined ? undefined : applied[paired.form.id]
      } else {
        formOrigin = undefined
      }
      const values = frameValues(pending, {
        automatic,
        connections,
        formOrigin,
        pair: paired,
        resting,
        settings: options,
      })
      if (Object.entries(values).some(([key, value]) => applied[key] !== value)) {
        applied = values
        player.patchParameterValues(values)
      }
    }
    player.patchParameterValues(resting)
    const subscribe = props.subscribe ?? subscribeLocalLipSync
    const subscription = subscribe(id, (input) => {
      if (!disposed && input.widgetId === id && input.source === options.source) {
        pending = input
        if (request === 0) {
          request = requestAnimationFrame(draw)
        }
      }
    })
    Promise.resolve(subscription)
      .then((unsubscribe) => {
        if (disposed) {
          unsubscribe()
        } else {
          stop = unsubscribe
        }
      })
      .catch((cause: unknown) => console.error('Poffo lip sync subscription failed', cause))
    onCleanup(() => {
      disposed = true
      cancelAnimationFrame(request)
      stop?.()
      player.clearParameterValues(Object.keys(resting))
    })
  })
}
