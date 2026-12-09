import {type Accessor, createEffect, createMemo, onCleanup} from 'solid-js'
import type {PuppetDocument} from '@winter-love/puppet/player'
import type {SemanticBinding} from '@winter-love/wallpaper/settings/semantics'
import {semanticTargets} from '@winter-love/wallpaper/settings/semantic-targets'
import {createActionPlayback} from '../../../../wallpaper/src/features/semantics/action-playback'
import {menuActions} from '../../../../wallpaper/src/features/semantics/menu-actions'
import {modelActions} from '../../../../wallpaper/src/features/semantics/model-actions'
import {selectSemanticActions} from '../../../../wallpaper/src/features/semantics/select-actions'
import type {
  CharacterAction,
  SemanticPlayer,
} from '../../../../wallpaper/src/features/semantics/types'
import {useNarrationExpressions} from '../voice/use-narration-expressions'
import {narrationEmotions} from './narration-emotions'

interface UseCharacterActionsProps extends Pick<
  Parameters<typeof useNarrationExpressions>[0],
  'voice' | 'widgetId'
> {
  readonly bindings: Accessor<readonly SemanticBinding[] | undefined>
  readonly document: Accessor<PuppetDocument | null>
  readonly player: Accessor<SemanticPlayer | null>
}

const ashLabels = new Map([
  ['Shrink', '작아지기'],
  ['Glasses', '안경'],
  ['Walk Forward', '앞으로 걷기'],
  ['Remove Coat', '외투 벗기'],
])

const matchesAction = (actions: readonly CharacterAction[], target: CharacterAction['action']) =>
  actions.some(({action}) => action.kind === target.kind && action.id === target.id)

export const useCharacterActions = (props: UseCharacterActionsProps) => {
  const actions = createMemo(() => {
    const document = props.document()
    return document === null ? [] : modelActions(document)
  })
  const menuBindings = createMemo(
    () => props.bindings()?.filter((binding) => binding.category === 'menu') ?? [],
  )
  const narrationBindings = createMemo(
    () =>
      (props.bindings() ?? []).filter(
        (binding) => binding.enabled && (binding.category ?? 'emotion') === 'emotion',
      ),
    [],
    {
      equals: (previous, next) =>
        previous.length === next.length &&
        previous.every((binding, index) => binding === next[index]),
    },
  )
  const expressionBindings = createMemo(() => {
    const documentReady = props.document() !== null
    const available = actions()
    return narrationBindings().flatMap((binding) => {
      const targets = semanticTargets(binding).filter(
        (target) =>
          target.kind === 'expression' && (!documentReady || matchesAction(available, target)),
      )
      return targets.length === 0 ? [] : [{...binding, actions: targets}]
    })
  })
  const menu = createMemo(() => {
    const available = new Set(
      menuBindings()
        .filter((binding) =>
          semanticTargets(binding).some((target) => matchesAction(actions(), target)),
        )
        .map(({id}) => id),
    )
    return menuActions(menuBindings())
      .filter(({id}) => available.has(id))
      .map((item) => ({
        ...item,
        label: props.widgetId() === 'ash' ? (ashLabels.get(item.label) ?? item.label) : item.label,
      }))
  })
  const frame = useNarrationExpressions({
    voice: props.voice,
    widgetId: props.widgetId,
  })

  createEffect(() => {
    const player = props.player()
    if (player === null) {
      return
    }
    const playback = createActionPlayback(player)
    onCleanup(playback.dispose)
    createEffect(() => {
      const current = frame()
      playback.sync(
        selectSemanticActions({
          actions: actions(),
          bindings: [...menuBindings(), ...expressionBindings()],
          frame: current?.widgetId === props.widgetId() ? current : null,
        }),
      )
    })
  })
  return {emotions: createMemo(() => narrationEmotions(expressionBindings())), menu}
}
