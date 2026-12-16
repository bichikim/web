import type {SemanticBinding} from '@winter-love/wallpaper/settings/semantics'

const gestures = [
  [
    'ash:glance-around',
    '캐릭터가 주변을 직접 살필 때나 사용자가 두리번거리는 동작을 부탁했을 때 사용한다.\n잠깐만요, 주위를 한번 둘러볼게요.',
  ],
  [
    'ash:nod',
    '상대의 말을 듣고 고개를 끄덕이는 짧은 수긍이나 확인을 표현할 때 사용한다.\n응, 무슨 뜻인지 알겠어요.',
  ],
] as const

export const ashGestureBindings: readonly SemanticBinding[] = gestures.map(([id, text]) => ({
  action: {id, kind: 'motion'},
  category: 'emotion',
  enabled: true,
  examples: [{language: 'ko', text}],
  exclusiveGroup: 'Head gesture',
  id,
  mode: 'toggle',
  parameterId: null,
  text,
  threshold: 0.8,
}))

export const ashGestureIds: ReadonlySet<string> = new Set(gestures.map(([id]) => id))
