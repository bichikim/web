import {mouthPairValues} from '@winter-love/poffo-player/lipsync/mouth-pair'
import {expect, it} from 'vitest'
import {companionLipSync, DEFAULT_COMPANION_LIPSYNC} from '../lipsync'

const mouth = {
  form: {defaultValue: 0, id: 'ParamMouthForm', maximum: 1, minimum: -1},
  opening: {defaultValue: 0, id: 'ParamMouthOpenY', maximum: 1, minimum: 0},
}

it('should preserve the Ee mouth size while configuring the corner correction', () => {
  const settings = companionLipSync(DEFAULT_COMPANION_LIPSYNC)
  const ee = mouthPairValues(mouth, 'i', 1, settings ?? {})
  expect(ee.ParamMouthOpenY).toBeCloseTo(0.275, 3)
  expect(ee.ParamMouthForm).toBeCloseTo(0.585, 3)
  expect(settings?.shapes?.i).toMatchObject({
    additionalParameter: {amount: 1, parameterId: 'ParamMouthCornerDrop'},
  })
})

it('should preserve the open Ah pose', () => {
  const settings = companionLipSync(DEFAULT_COMPANION_LIPSYNC)
  expect(mouthPairValues(mouth, 'a', 1, settings ?? {})).toEqual(
    mouthPairValues(mouth, 'a', 1, DEFAULT_COMPANION_LIPSYNC),
  )
})

it.each([null, 'custom-ee'])('should respect the selected Ee binding %s', (parameterId) => {
  const settings = companionLipSync({
    ...DEFAULT_COMPANION_LIPSYNC,
    shapes: {i: {parameterId}},
  })
  expect(settings?.shapes?.i?.parameterId).toBe(parameterId)
  expect(settings?.shapes?.i?.additionalParameter).toBeUndefined()
})
