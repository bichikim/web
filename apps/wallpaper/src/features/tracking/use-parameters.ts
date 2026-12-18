import {modelTouchParameters} from '../touch'
import {type Accessor, createResource, createSignal} from 'solid-js'
import {modelParameters} from '@winter-love/poffo-player/tracking/model-parameters'
import {SAMPLE_PUPPET_ID} from '@winter-love/poffo-player/constants'
import type {ParameterSource as PlayerParameterSource} from '@winter-love/poffo-player'
import {modelActions} from '../semantics/model-actions'
import type {CharacterAction} from '../semantics/types'

export interface ParameterSource extends PlayerParameterSource {
  readonly actions?: Accessor<readonly CharacterAction[]>
}

interface UseParametersProps {
  readonly assetId: Accessor<string | null>
  readonly enabled: Accessor<boolean>
  readonly load: (id: string) => Promise<string | Blob>
}
export const useParameters = (props: UseParametersProps): ParameterSource => {
  const [error, setError] = createSignal<string | null>(null)
  const [parameters] = createResource(
    () => props.enabled() && props.assetId(),
    async (id) => {
      setError(null)
      try {
        const {preparePuppetDocument, createDemoDocument} =
          await import('@winter-love/puppet/player')
        const prepared = await preparePuppetDocument(
          id === SAMPLE_PUPPET_ID
            ? {document: createDemoDocument()}
            : {source: await props.load(id)},
        )
        if (!prepared.ok) {
          throw new Error('Invalid Poffo document')
        }
        return {
          actions: modelActions(prepared.document),
          parameters: modelParameters(prepared.document),
          touchParameters: modelTouchParameters(prepared.document),
        }
      } catch (cause) {
        console.error('Poffo parameters could not be loaded', cause)
        setError('파라미터를 불러올 수 없어요.')
        return {actions: [], parameters: [], touchParameters: []}
      }
    },
    {initialValue: {actions: [], parameters: [], touchParameters: []}},
  )
  return {
    actions: () => parameters().actions,
    error,
    loading: () => parameters.loading,
    parameters: () => parameters().parameters,
    touchParameters: () => parameters().touchParameters,
  }
}
