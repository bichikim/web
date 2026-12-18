import {createMemo} from 'solid-js'
import {
  useTouchBindings,
  type UseTouchBindingsOptions,
} from '@winter-love/poffo-player/touch/use-touch-bindings'
import {formatText} from '../../components/text'
import {jointChainName} from '@winter-love/wallpaper/settings/builtin/joint-chain-name'
import {parameterName} from '@winter-love/wallpaper/settings/builtin/parameter-name'

export const useTouchEditor = (options: Omit<UseTouchBindingsOptions, 'chainName'>) => {
  const bindings = useTouchBindings({
    ...options,
    chainName: (ordinal) => `연결 ${ordinal}`,
  })
  const parameters = () => options.source.touchParameters?.() ?? []
  const {chains, selected} = bindings
  const names = createMemo(
    () =>
      new Map(
        parameters().map((parameter) => [
          parameter.id,
          `${parameter.name ?? ''} ${parameterName(parameter)}`,
        ]),
      ),
  )
  const items = createMemo(() => [
    ...chains().map((chain) => ({
      chain,
      description: formatText('관절 {value0}개{value1}', {
        value0: String(chain.joints.length),
        value1: chain.enabled ? '' : ' · 꺼짐',
      }),
      keywords: [
        chain.id,
        chain.name,
        ...chain.joints.map(
          (joint) => `${joint.parameterId ?? ''} ${names().get(joint.parameterId ?? '') ?? ''}`,
        ),
      ].join(' '),
      kind: 'chain' as const,
      label: jointChainName(chain) || '관절 연결',
      value: `chain:${chain.id}`,
    })),
    ...selected().map((parameter) => ({
      description: '개별 파라미터',
      keywords: `${parameter.id} ${parameter.name ?? ''}`,
      kind: 'parameter' as const,
      label: parameterName(parameter),
      parameter,
      value: `parameter:${parameter.id}`,
    })),
  ])
  return {...bindings, items}
}
