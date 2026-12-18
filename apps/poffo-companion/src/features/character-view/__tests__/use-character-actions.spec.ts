/** @vitest-environment jsdom */
import {batch, createSignal} from 'solid-js'
import {cleanup, renderHook} from '@solidjs/testing-library'
import {createEmptyDocument} from '@winter-love/puppet/player'
import type {SemanticBinding} from '@winter-love/wallpaper/settings/semantics'
import {toggleMenuAction} from '@winter-love/wallpaper/settings/toggle-menu-action'
import type {VoiceStatus} from '@winter-love/voice-readout/readout'
import type {VoicePlayback} from '@winter-love/voice-readout/types'
import {afterEach, expect, test, vi} from 'vitest'
import {useCharacterActions} from '../use-character-actions'

afterEach(cleanup)

test('layers a head gesture over idle, releases it on neutral speech, and offers prepared hand poses', () => {
  const pose: SemanticBinding = {
    action: {id: '엄지 척', kind: 'expression'},
    category: 'behavior',
    enabled: true,
    id: 'ash:thumbs-up',
    mode: 'toggle',
    parameterId: null,
    text: '잘한 일을 보고 엄지를 들어요.',
    threshold: 0.8,
  }
  const document = {
    ...createEmptyDocument(),
    expressions: [{id: '엄지 척', parameters: []}],
    motions: ['idle', 'ash:glance-around', 'ash:nod'].map((id) => ({duration: 2, id, tracks: []})),
  }
  const message = {
    chat: 'chat',
    expressions: [
      {emotion: 'ash:glance-around', end: 4, start: 0},
      {emotion: 'ash:glance-around', end: 8, start: 4},
      {emotion: null, end: 12, start: 8},
      {emotion: 'ash:thumbs-up', end: 16, start: 12},
    ],
    id: 'spoken-reply',
    text: '주변을 한번 살펴볼게요. 잘했어요.',
  }
  const [playback, setPlayback] = createSignal<VoicePlayback | null>(null)
  const [status, setStatus] = createSignal<VoiceStatus>('playing')
  const fadeOut = vi.fn()
  const player = {
    playMotion: vi.fn(),
    resetMotionHistory: vi.fn(),
    setExpressionLayer: vi.fn(() => true),
    startMotion: vi.fn(() => ({fadeOut, stop: vi.fn()})),
  }
  const {result} = renderHook(() =>
    useCharacterActions({
      bindings: () => [pose, {...pose, id: 'ash:random-example'}],
      document: () => document,
      player: () => player,
      voice: {playback, selected: () => message, status},
      widgetId: () => 'ash',
    }),
  )
  expect(result.emotions().map(({id}) => id)).toEqual([
    'ash:thumbs-up',
    'ash:glance-around',
    'ash:nod',
  ])
  setPlayback({message, offset: 0})
  setPlayback({message, offset: 4})
  expect(player.startMotion).toHaveBeenCalledExactlyOnceWith('ash:glance-around', {
    blend: 'add',
    loop: false,
  })
  expect(player.playMotion).not.toHaveBeenCalled()
  setPlayback({message, offset: 8})
  expect(fadeOut).toHaveBeenCalledOnce()
  setPlayback({message, offset: 12})
  expect(player.setExpressionLayer).toHaveBeenCalledExactlyOnceWith(expect.any(String), '엄지 척')
  setStatus('paused')
  expect(player.setExpressionLayer).toHaveBeenLastCalledWith(expect.stringContaining('엄지 척'))
})

test('should select the audible emotion and release it for a neutral segment', () => {
  const first = '오랫동안 기다리던 일이 잘됐어요!'
  const neutral = '결과는 문서에서 확인할 수 있어요.'
  const second = '처음 듣는 칭찬이라 조금 쑥스럽네요.'
  const neutralStart = first.length + 1
  const secondStart = neutralStart + neutral.length + 1
  const message = {
    chat: 'chat',
    expressions: [
      {emotion: 'happy', end: first.length, start: 0},
      {emotion: null, end: secondStart - 1, start: neutralStart},
      {emotion: 'shy', end: secondStart + second.length, start: secondStart},
    ],
    id: 'reply',
    text: `${first} ${neutral} ${second}`,
  }
  const [playback, setPlayback] = createSignal<VoicePlayback | null>(null)
  const [status, setStatus] = createSignal<VoiceStatus>('generating')
  const bindings: readonly SemanticBinding[] = [
    {
      action: {id: 'happy', kind: 'expression'},
      enabled: true,
      id: 'happy',
      mode: 'toggle',
      parameterId: null,
      text: `기쁜 소식을 전할 때 사용한다.\n${first}`,
      threshold: 0.8,
    },
    {
      action: {id: 'shy', kind: 'expression'},
      enabled: true,
      id: 'shy',
      mode: 'toggle',
      parameterId: null,
      text: second,
      threshold: 0.8,
    },
  ]
  const document = {
    ...createEmptyDocument(),
    expressions: bindings.map(({id}) => ({id, parameters: []})),
  }
  const setExpressionLayer = vi.fn(() => true)
  const player = {resetMotionHistory: vi.fn(), setExpressionLayer, startMotion: vi.fn()}
  const {result} = renderHook(() =>
    useCharacterActions({
      bindings: () => bindings,
      document: () => document,
      player: () => player,
      voice: {playback, selected: () => message, status},
      widgetId: () => 'ash',
    }),
  )

  expect(result.emotions()[0]).toMatchObject({
    description: '기쁜 소식을 전할 때 사용한다.',
    examples: first,
    id: 'happy',
  })
  expect(setExpressionLayer).not.toHaveBeenCalled()
  batch(() => {
    setPlayback({message, offset: 0})
    setStatus('playing')
  })
  expect(setExpressionLayer).toHaveBeenCalledExactlyOnceWith(expect.any(String), 'happy')

  batch(() => {
    setPlayback(null)
    setStatus('buffering')
  })
  expect(setExpressionLayer).toHaveBeenCalledTimes(1)
  batch(() => {
    setPlayback({message, offset: neutralStart})
    setStatus('playing')
  })
  expect(setExpressionLayer).toHaveBeenLastCalledWith(expect.stringContaining('happy'))
  setPlayback({message, offset: secondStart})
  expect(setExpressionLayer).toHaveBeenLastCalledWith(expect.any(String), 'shy')
  batch(() => {
    setPlayback(null)
    setStatus('idle')
  })
  expect(setExpressionLayer).toHaveBeenLastCalledWith(expect.stringContaining('shy'))
})

test('should apply configured menu actions while idle and release the previous motion in their group', () => {
  const common = {
    category: 'menu',
    enabled: true,
    exclusiveGroup: 'body',
    mode: 'toggle',
    parameterId: null,
    text: '',
    threshold: 0.8,
  } as const
  const [bindings, setBindings] = createSignal<readonly SemanticBinding[]>([
    {...common, action: {id: 'Walk:0', kind: 'motion'}, id: 'walk', menuLabel: 'Walk Forward'},
    {...common, action: {id: '작아지기', kind: 'expression'}, id: 'shrink', menuLabel: 'Shrink'},
    {...common, action: {id: 'missing', kind: 'motion'}, id: 'missing'},
  ])
  const document = {
    ...createEmptyDocument(),
    expressions: [{id: '작아지기', parameters: []}],
    motions: [{duration: 1, id: 'Walk:0', tracks: []}],
  }
  const stop = vi.fn()
  const player = {
    resetMotionHistory: vi.fn(),
    setExpressionLayer: vi.fn(() => true),
    startMotion: vi.fn(() => ({stop})),
  }
  const {result} = renderHook(() =>
    useCharacterActions({
      bindings,
      document: () => document,
      player: () => player,
      voice: {playback: () => null, selected: () => null, status: () => 'idle'},
      widgetId: () => 'ash',
    }),
  )

  expect(result.menu()).toEqual([
    {checked: false, id: 'walk', label: '앞으로 걷기'},
    {checked: false, id: 'shrink', label: '작아지기'},
  ])
  setBindings((value) => toggleMenuAction(value, 'walk'))
  expect(player.startMotion).toHaveBeenCalledExactlyOnceWith('Walk:0', {loop: true})
  setBindings((value) => toggleMenuAction(value, 'shrink'))
  expect(stop).toHaveBeenCalledOnce()
  expect(player.setExpressionLayer).toHaveBeenLastCalledWith(expect.any(String), '작아지기')
  setBindings((value) => toggleMenuAction(value, 'shrink'))
  expect(player.setExpressionLayer).toHaveBeenLastCalledWith(expect.any(String))
})
