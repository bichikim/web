// oxlint-disable no-await-in-loop -- One player renders and releases each pose in sequence.
import {createPlaybackMeter} from '@winter-love/voice-readout/create-playback-meter'
import {synthesizeVowel} from '../../../../packages/puppet/src/player/voice/__tests__/support/synthesize-vowel'
import {cleanup, render} from '@solidjs/testing-library'
import {createSignal} from 'solid-js'
import {afterEach, expect, test, vi} from 'vitest'
import * as playerModule from '@winter-love/puppet/player'
import type {PoffoLipSync} from '@winter-love/poffo-player/lipsync/settings'
import {usePuppet} from '../../src/features/background/use-puppet'
import {createLipSyncPublisher} from '../../src/features/lipsync'
import {builtinConnectionProfile} from '@winter-love/wallpaper/settings/builtin/profile'
import {sendSemanticFrame} from '../../src/features/semantics/channel'
import 'virtual:uno.css'
import ashUrl from '../../../wallpaper-web/public/models/white-cat/model.poffo?url'

vi.mock('@winter-love/puppet/player', async (importOriginal) => {
  const player = await importOriginal<typeof playerModule>()
  return {...player, createPlayer: vi.fn(player.createPlayer)}
})
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

test('should retain a vowel pose, gaze and state inputs together without replacing the animated player', async () => {
  const document = playerModule.createDemoDocument()
  const source = JSON.stringify({
    ...document,
    parameters: [
      ...document.parameters!,
      {defaultValue: 0, id: 'waiting', maximum: 1, minimum: 0, name: 'Waiting'},
    ],
  })
  const [lipsync, setLipsync] = createSignal<PoffoLipSync>({source: 'off'})
  const errors = vi.fn()
  render(() => {
    const [canvas, setCanvas] = createSignal<HTMLCanvasElement | null>(null)
    usePuppet({
      agentBindings: () => ({working: {parameterId: 'waiting'}}),
      assetId: () => 'combined-inputs',
      browserRenderer: 'pixi-webgl',
      canvas,
      lipsync,
      lipsyncId: () => 'combined-widget',
      load: async () => source,
      onError: errors,
      tracking: () => 'cursor',
      trackingBindings: () => ({headY: {parameterId: null}}),
    })
    return (
      <div class="h-60 w-80">
        <canvas ref={setCanvas} role="img" aria-label="Ash 캐릭터" class="h-full w-full" />
      </div>
    )
  })
  await expect.poll(() => vi.mocked(playerModule.createPlayer).mock.results.length).toBe(1)
  const player = await vi.mocked(playerModule.createPlayer).mock.results[0]!.value
  await expect.poll(() => playerModule.getPlayerBufferingInfo(player).status).toBe('active')
  globalThis.dispatchEvent(
    new CustomEvent('poffo-agent-state:combined-widget', {detail: {working: true}}),
  )
  await expect.poll(() => player.getParameterValue('waiting')).toBe(1)
  setLipsync({gain: 1, shapes: {a: {parameterId: 'angle-y'}}, source: 'voice'})
  const publish = createLipSyncPublisher('combined-widget')
  publish('voice', 0.8, 'a')
  await expect.poll(() => player.getParameterValue('angle-y')).toBeCloseTo(24)
  expect(player.getParameterValue('waiting')).toBe(1)
  globalThis.dispatchEvent(new PointerEvent('pointermove', {clientX: 800, clientY: 100}))
  await expect.poll(() => player.getParameterValue('angle-x')).toBeGreaterThan(1)
  expect(player.getParameterValue('angle-y')).toBeCloseTo(24)
  expect(player.getParameterValue('waiting')).toBe(1)
  globalThis.dispatchEvent(new CustomEvent('poffo-agent-state:combined-widget', {detail: {}}))
  await expect.poll(() => player.getParameterValue('waiting')).toBe(0)
  expect(player.getParameterValue('angle-y')).toBeCloseTo(24)
  publish('voice', 0)
  await expect.poll(() => player.getParameterValue('angle-y')).toBe(0)
  expect(playerModule.createPlayer).toHaveBeenCalledOnce()
  expect(errors).not.toHaveBeenCalled()
})

test('should apply vowel poses and semantic expressions to the bundled Ash player', async () => {
  const blob = await fetch(ashUrl).then((response) => response.blob())
  const rendered = Promise.withResolvers<void>()
  const errors = vi.fn((cause: unknown) => rendered.reject(cause))
  render(() => {
    const [canvas, setCanvas] = createSignal<HTMLCanvasElement | null>(null)
    usePuppet({
      assetId: () => 'builtin:ash',
      browserRenderer: 'pixi-webgl',
      canvas,
      lipsync: () => ({gain: 1, source: 'voice'}),
      lipsyncId: () => 'ash-widget',
      load: async () => blob,
      onAfterRender: () => rendered.resolve(),
      onError: errors,
      semanticBindings: () => [
        ...(builtinConnectionProfile('builtin:ash')?.connections.semanticBindings ?? []),
        {
          actions: [
            {id: '반짝이는 눈', kind: 'expression'},
            {id: '노트 들기', kind: 'expression'},
          ],
          enabled: true,
          exclusiveGroup: '묶음',
          id: 'combined',
          mode: 'toggle',
          parameterId: null,
          text: '기쁜 마음으로 기록했어요',
          threshold: 0.8,
        },
      ],
      tracking: () => 'cursor',
    })
    return (
      <div class="h-160 w-120">
        <canvas ref={setCanvas} role="img" aria-label="Ash 캐릭터" class="h-full w-full" />
      </div>
    )
  })
  await rendered.promise
  expect(playerModule.createPlayer).toHaveBeenCalledOnce()
  const model = vi.mocked(playerModule.createPlayer).mock.calls[0]![0].document
  const parameters = model.parameters ?? []
  expect(model.motions.find((motion) => motion.id === 'Idle:0')?.tracks).toHaveLength(23)
  expect(new Set(parameters.map((parameter) => parameter.name)).size).toBe(parameters.length)
  expect(parameters.find((parameter) => parameter.id === 'ParamMouthOpenY')?.name).toBe(
    'Mouth Open',
  )
  expect(parameters.find((parameter) => parameter.id === 'ParamMouthForm')?.name).toBe('Mouth Form')
  const player = await vi.mocked(playerModule.createPlayer).mock.results[0]!.value
  await expect.poll(() => playerModule.getPlayerBufferingInfo(player).status).toBe('active')
  await sendSemanticFrame({scores: {'ash:excited': 1}, widgetId: 'ash-widget'})
  await expect.poll(() => player.getParameterValue('Param71'), {timeout: 3000}).toBeCloseTo(1)
  await sendSemanticFrame({scores: {'ash:sad-tears': 0.9038512399246472}, widgetId: 'ash-widget'})
  await expect.poll(() => player.getParameterValue('Param70'), {timeout: 3000}).toBeCloseTo(1)
  await sendSemanticFrame({scores: {'ash:sad-tears': -1}, widgetId: 'ash-widget'})
  await expect.poll(() => player.getParameterValue('Param70'), {timeout: 3000}).toBeCloseTo(0)
  await sendSemanticFrame({previewId: 'ash:notes', scores: {}, widgetId: 'ash-widget'})
  await expect
    .poll(
      () => [
        player.getParameterValue('Param75'),
        player.getParameterValue('Param81'),
        player.getParameterValue('Param89'),
      ],
      {timeout: 3000},
    )
    .toEqual([1, 1, 1])
  await sendSemanticFrame({previewId: 'ash:walking', scores: {}, widgetId: 'ash-widget'})
  await expect.poll(() => player.getParameterValue('Param110'), {timeout: 3000}).toBeCloseTo(1)
  await expect.poll(() => player.getParameterValue('Param111')).toBeGreaterThan(0.5)
  await sendSemanticFrame({scores: {}, widgetId: 'ash-widget'})
  await expect.poll(() => player.getParameterValue('Param110'), {timeout: 3000}).toBeCloseTo(0.08)
  await sendSemanticFrame({scores: {combined: 1}, widgetId: 'ash-widget'})
  await expect
    .poll(() => [player.getParameterValue('Param71'), player.getParameterValue('Param89')], {
      timeout: 3000,
    })
    .toEqual([1, 1])
  await sendSemanticFrame({scores: {'ash:sad-tears': 1}, widgetId: 'ash-widget'})
  await expect
    .poll(() => [player.getParameterValue('Param70'), player.getParameterValue('Param89')], {
      timeout: 3000,
    })
    .toEqual([1, 0])
  await expect.poll(() => player.getParameterValue('Param71'), {timeout: 3000}).toBeCloseTo(0)
  await sendSemanticFrame({fallbackId: 'ash:excited', scores: {}, widgetId: 'ash-widget'})
  await expect
    .poll(() => [player.getParameterValue('Param70'), player.getParameterValue('Param89')], {
      timeout: 3000,
    })
    .toEqual([0, 0])
  await sendSemanticFrame({fallbackId: 'ash:notes', scores: {}, widgetId: 'ash-widget'})
  await expect.poll(() => player.getParameterValue('Param89'), {timeout: 3000}).toBeCloseTo(1)
  await sendSemanticFrame({scores: {}, widgetId: 'ash-widget'})
  await sendSemanticFrame({previewId: 'combined', scores: {}, widgetId: 'ash-widget'})
  await expect
    .poll(() => [player.getParameterValue('Param71'), player.getParameterValue('Param89')], {
      timeout: 3000,
    })
    .toEqual([1, 1])
  await sendSemanticFrame({scores: {combined: 1}, widgetId: 'ash-widget'})
  await expect
    .poll(() => [player.getParameterValue('Param71'), player.getParameterValue('Param89')], {
      timeout: 3000,
    })
    .toEqual([1, 1])
  await sendSemanticFrame({
    narration: {phase: 'ended'},
    scores: {combined: 1},
    widgetId: 'ash-widget',
  })
  await expect
    .poll(() => [player.getParameterValue('Param71'), player.getParameterValue('Param89')], {
      timeout: 3000,
    })
    .toEqual([0, 0])
  await sendSemanticFrame({previewId: 'ash:shrink', scores: {}, widgetId: 'ash-widget'})
  await expect.poll(() => player.getParameterValue('Param95'), {timeout: 3000}).toBeCloseTo(1)
  await sendSemanticFrame({scores: {}, widgetId: 'ash-widget'})
  await expect.poll(() => player.getParameterValue('Param95'), {timeout: 3000}).toBeCloseTo(0)
  globalThis.dispatchEvent(new PointerEvent('pointermove', {clientX: 800, clientY: 80}))
  await expect.poll(() => player.getParameterValue('ParamAngleY')).toBeGreaterThan(1)
  const publish = createLipSyncPublisher('ash-widget')
  for (const pose of [
    {form: 0, open: 0.9, shape: 'a'},
    {form: 0.9, open: 0.55, shape: 'i'},
    {form: -0.8, open: 0.25, shape: 'u'},
    {form: 0.45, open: 0.65, shape: 'e'},
    {form: -0.6, open: 0.65, shape: 'o'},
    {form: 0, open: 0, shape: 'closed'},
  ] as const) {
    publish('voice', 1, pose.shape)
    // Each pose must be rendered before the next input replaces it.
    // oxlint-disable-next-line no-await-in-loop
    await expect
      .poll(() => [
        player.getParameterValue('ParamMouthOpenY'),
        player.getParameterValue('ParamMouthForm'),
      ])
      .toEqual([pose.open, pose.form])
  }
  publish('voice', 0.1, 'i')
  await expect.poll(() => player.getParameterValue('ParamMouthOpenY')).toBeCloseTo(0.055)
  expect(player.getParameterValue('ParamMouthForm')).toBeLessThan(0.3)
  let clock = 0
  const meter = createPlaybackMeter({
    clock: () => clock,
    onLevel: () => undefined,
    onShape: (shape, level, weights, pose) => publish('voice', level, shape, {...pose, weights}),
  })
  const vowel = synthesizeVowel([480, 820], {length: 640, rate: 16000})
  const samples = Float32Array.from({length: 16000}, (_, index) => vowel[index % vowel.length]!)
  const stop = meter.track(
    {sampleRate: 16000, samples, text: '이 글은 입모양 판정에 쓰지 않음'},
    0,
    1,
  )
  try {
    clock = 0.1
    await expect.poll(() => player.getParameterValue('ParamMouthForm')).toBeLessThan(-0.3)
    expect(player.getParameterValue('ParamMouthOpenY')).toBeGreaterThan(0.2)
    clock = 1.1
    await expect.poll(() => player.getParameterValue('ParamMouthOpenY')).toBe(0)
  } finally {
    stop()
    meter.dispose()
  }
  const closure = createPlaybackMeter({
    clock: () => clock,
    onLevel: () => undefined,
    onShape: (shape, level, weights, pose) => publish('voice', level, shape, {...pose, weights}),
  })
  clock = 0
  const stopClosure = closure.track(
    {
      sampleRate: 16000,
      samples,
      shapeCues: [
        {end: 0.3, shape: 'o', start: 0},
        {end: 0.39, shape: 'closed', start: 0.3},
        {end: 1, shape: 'o', start: 0.39},
      ],
    },
    0,
    1,
  )
  try {
    clock = 0.2
    await expect.poll(() => player.getParameterValue('ParamMouthOpenY')).toBeGreaterThan(0.2)
    clock = 0.34
    await expect.poll(() => player.getParameterValue('ParamMouthOpenY')).toBe(0)
    await expect.poll(() => player.getParameterValue('ParamMouthForm')).toBeCloseTo(0)
    clock = 0.46
    await expect.poll(() => player.getParameterValue('ParamMouthOpenY')).toBeGreaterThan(0.2)
    expect(player.getParameterValue('ParamMouthForm')).toBeLessThan(-0.3)
  } finally {
    stopClosure()
    closure.dispose()
  }
  publish('voice', 0)
  await expect.poll(() => player.getParameterValue('ParamMouthOpenY')).toBe(0)
  await expect.poll(() => player.getParameterValue('ParamMouthForm')).toBe(0)
  const output = model.physics?.chains
    ?.flatMap((chain) => chain.outputs)
    .find((candidate) =>
      parameters.some(
        (parameter) =>
          parameter.id === candidate.parameterId && parameter.maximum > parameter.defaultValue,
      ),
    )
  expect(output).toBeDefined()
  const parameter = parameters.find((candidate) => candidate.id === output!.parameterId)!
  const held = parameter.defaultValue + (parameter.maximum - parameter.defaultValue) * 0.25
  player.patchParameterBlends({[parameter.id]: {mode: 'overwrite', value: held}}, 'interaction')
  expect(await playerModule.flushPlayerInputs(player)).toBe('applied')
  expect(player.getParameterValue(parameter.id)).toBeCloseTo(held)
  expect(player.releaseParameterPhysics([parameter.id])).toContain(parameter.id)
  expect(await playerModule.flushPlayerInputs(player)).toBe('applied')
  await expect.poll(() => player.getParameterValue(parameter.id)).not.toBeCloseTo(held, 4)
  expect(playerModule.getPlayerBufferingInfo(player).status).toBe('active')
  expect(errors).not.toHaveBeenCalled()
}, 30_000)

test('should activate each builtin detail together with its prop and release the whole bundle', async () => {
  const blob = await fetch(ashUrl).then((response) => response.blob())
  const rendered = Promise.withResolvers<void>()
  render(() => {
    const [canvas, setCanvas] = createSignal<HTMLCanvasElement | null>(null)
    usePuppet({
      assetId: () => 'builtin:ash',
      browserRenderer: 'pixi-webgl',
      canvas,
      lipsyncId: () => 'prop-widget',
      load: async () => blob,
      onAfterRender: () => rendered.resolve(),
      onError: (cause) => rendered.reject(cause),
      semanticBindings: () => builtinConnectionProfile('builtin:ash')?.connections.semanticBindings,
      tracking: () => 'off',
    })
    return (
      <div class="h-160 w-120">
        <canvas ref={setCanvas} role="img" aria-label="소품 행동 캐릭터" class="h-full w-full" />
      </div>
    )
  })
  await rendered.promise
  const player = await vi.mocked(playerModule.createPlayer).mock.results[0]!.value
  for (const pose of [
    {id: 'ash:press-left', parameters: ['Param84', 'Param96']},
    {id: 'ash:press-right', parameters: ['Param84', 'Param94']},
    {id: 'ash:notes-detail', parameters: ['Param89', 'Param93']},
  ]) {
    await sendSemanticFrame({fallbackId: pose.id, scores: {}, widgetId: 'prop-widget'})
    await expect
      .poll(() => pose.parameters.map((id) => player.getParameterValue(id)), {timeout: 3000})
      .toEqual([1, 1])
    await sendSemanticFrame({
      fallbackId: pose.id,
      narration: {phase: 'ended'},
      scores: {},
      widgetId: 'prop-widget',
    })
    await expect
      .poll(() => pose.parameters.map((id) => player.getParameterValue(id)), {timeout: 3000})
      .toEqual([0, 0])
    await sendSemanticFrame({previewId: pose.id, scores: {}, widgetId: 'prop-widget'})
    await expect
      .poll(() => pose.parameters.map((id) => player.getParameterValue(id)), {timeout: 3000})
      .toEqual([1, 1])
    await sendSemanticFrame({scores: {}, widgetId: 'prop-widget'})
    await expect
      .poll(() => pose.parameters.map((id) => player.getParameterValue(id)), {timeout: 3000})
      .toEqual([0, 0])
  }
}, 30_000)
