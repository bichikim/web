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
import {ashGestureBindings, ashGestureIds} from '../library/ash-gestures'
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
const speechPoses = new Set([
  'ash:cat-paws',
  'ash:coffee',
  'ash:controller',
  'ash:finger-heart',
  'ash:microphone',
  'ash:noodles',
  'ash:notes-detail',
  'ash:thumbs-up',
])

const availableNarration = (
  settings: readonly SemanticBinding[],
  actions: readonly CharacterAction[] | null,
  ash: boolean,
) => {
  const described = settings.flatMap((binding) => {
    if (binding.enabled && (binding.category ?? 'emotion') === 'emotion') {
      return [binding]
    }
    return binding.enabled && ash && binding.category === 'behavior' && speechPoses.has(binding.id)
      ? [{...binding, category: 'emotion' as const}]
      : []
  })
  return (ash ? [...described, ...ashGestureBindings] : described).flatMap((binding) => {
    const targets = semanticTargets(binding).filter(
      (target) => actions === null || matchesAction(actions, target),
    )
    return targets.length === 0 ? [] : [{...binding, actions: targets}]
  })
}

const matchesAction = (actions: readonly CharacterAction[], target: CharacterAction['action']) =>
  actions.some(({action}) => action.kind === target.kind && action.id === target.id)

export const useCharacterActions = (props: UseCharacterActionsProps) => {
  const ash = () => props.widgetId() === 'ash'
  const actions = createMemo(() => {
    const document = props.document()
    if (document === null) {
      return []
    }
    return modelActions(document).map((item) =>
      ash() && item.action.kind === 'motion' && ashGestureIds.has(item.action.id)
        ? {...item, motionOptions: {blend: 'add' as const, loop: false}}
        : item,
    )
  })
  const menuBindings = createMemo(
    () => props.bindings()?.filter((binding) => binding.category === 'menu') ?? [],
  )
  const narrationBindings = createMemo(() =>
    availableNarration(props.bindings() ?? [], props.document() === null ? null : actions(), ash()),
  )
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
        label: ash() ? (ashLabels.get(item.label) ?? item.label) : item.label,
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
          bindings: [...menuBindings(), ...narrationBindings()],
          frame: current?.widgetId === props.widgetId() ? current : null,
        }),
      )
    })
  })
  return {emotions: createMemo(() => narrationEmotions(narrationBindings())), menu}
}
