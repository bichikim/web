/** @vitest-environment jsdom */
import {cleanup, renderHook} from '@solidjs/testing-library'
import {DEFAULT_POFFO_TOUCH} from '@winter-love/poffo-player/touch/settings'
import {afterEach, expect, test} from 'vitest'
import {useWidget} from '../use-widget'

const ashKey = 'poffo-companion:widget:ash'
const importedKey = 'poffo-companion:widget:imported'
const configureSavedTouch = (key: string) =>
  localStorage.setItem(
    key,
    JSON.stringify({
      mode: 'local',
      speech: {
        enabled: true,
        touch: {
          ...DEFAULT_POFFO_TOUCH,
          enabled: false,
          parameters: {Param53: {gain: 0.6}, ParamAngleX: {parts: ['custom-face']}},
        },
        x: 0.9,
        y: 0.05,
      },
    }),
  )

afterEach(() => {
  cleanup()
  localStorage.removeItem(ashKey)
  localStorage.removeItem(importedKey)
})

test('should start Ash chest and waist movement from separate parts', () => {
  const {result} = renderHook(() => useWidget(() => 'ash'))
  const parameters = result.settings().speech.touch?.parameters
  expect(parameters).toMatchObject({
    Param61: {axis: 'x', gain: 0.8, releaseMode: 'spring'},
    ParamBodyAngleZ: {axis: 'x', gain: 0.25},
  })
  const waist = parameters?.Param61?.parts
  expect(waist).toEqual(expect.arrayContaining(['ArtMesh423', 'ArtMesh424', 'ArtMesh324']))
  expect(parameters?.ParamBodyAngleZ?.parts).toEqual(waist)
  for (const id of ['Param53', 'Param54', 'Param55', 'Param56']) {
    const chest = parameters?.[id]?.parts
    expect(chest).toEqual(expect.arrayContaining(['ArtMesh413', 'ArtMesh414']))
    expect(chest?.filter((part) => waist?.includes(part))).toEqual([])
  }
})

test('should update saved Ash touch regions while keeping the user settings', () => {
  configureSavedTouch(ashKey)
  const {result} = renderHook(() => useWidget(() => 'ash'))
  expect(result.settings()).not.toHaveProperty('mode')
  expect(result.settings()).toMatchObject({
    speech: {
      touch: {
        enabled: false,
        parameters: {
          Param53: {gain: 0.6, parts: expect.arrayContaining(['ArtMesh413'])},
          Param61: {parts: expect.arrayContaining(['ArtMesh423'])},
          ParamAngleX: {parts: ['custom-face']},
        },
      },
    },
  })
  expect(result.settings().speech.touch?.parameters?.Param54).toBeUndefined()
})

test('should keep the saved waist binding while adding the release spring', () => {
  localStorage.setItem(
    ashKey,
    JSON.stringify({
      speech: {
        enabled: true,
        touch: {...DEFAULT_POFFO_TOUCH, parameters: {Param61: {gain: 0.65, parts: ['ArtMesh423']}}},
        touchBindingsVersion: 15,
        x: 0.9,
        y: 0.05,
      },
    }),
  )
  const {result} = renderHook(() => useWidget(() => 'ash'))
  expect(result.settings().speech.touch?.parameters?.Param61).toEqual({
    gain: 0.65,
    parts: ['ArtMesh423'],
    releaseMode: 'spring',
  })
})

test('should retain later waist binding edits after Ash has the new regions', () => {
  const {result} = renderHook(() => useWidget(() => 'ash'))
  const speech = result.settings().speech
  if (speech.touch === undefined) {
    throw new Error('Missing Ash touch settings')
  }
  const {Param61: removed, ...parameters} = speech.touch.parameters ?? {}
  expect(removed).toBeDefined()
  result.configure({speech: {...speech, touch: {...speech.touch, parameters}}})

  const {result: reloaded} = renderHook(() => useWidget(() => 'ash'))
  expect(reloaded.settings().speech.touch?.parameters?.Param61).toBeUndefined()
})

test('should keep custom character touch bindings from storage', () => {
  configureSavedTouch(importedKey)
  const {result} = renderHook(() => useWidget(() => 'imported'))
  expect(result.settings().speech.touch?.parameters).toEqual({
    Param53: {gain: 0.6},
    ParamAngleX: {parts: ['custom-face']},
  })
})

test('should restore the last camera mode and its calibration after toggling off and reopening', () => {
  localStorage.setItem(
    ashKey,
    JSON.stringify({
      tracking: 'camera-pose',
      trackingProfiles: {'camera-pose': {options: {cameraGainX: 1.6}}},
    }),
  )
  const {result} = renderHook(() => useWidget(() => 'ash'))
  result.toggleCameraTracking()
  expect(result.settings().tracking).toBe('off')

  const {result: reloaded} = renderHook(() => useWidget(() => 'ash'))
  reloaded.toggleCameraTracking()
  expect(reloaded.settings()).toMatchObject({
    tracking: 'camera-pose',
    trackingProfiles: {'camera-pose': {options: {cameraGainX: 1.6}}},
  })
})
