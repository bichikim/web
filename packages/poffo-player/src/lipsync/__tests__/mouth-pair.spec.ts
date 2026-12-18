import {expect, it} from 'vitest'
import {mouthPairValues, resolveMouthPair} from '../mouth-pair'

const opening = {defaultValue: 0, id: 'ParamMouthOpenY', maximum: 1, minimum: 0}
const form = {defaultValue: 0, id: 'ParamMouthForm', maximum: 1, minimum: -1}
it('should preserve the original opening weights while correcting vowel form independently', () => {
  const pair = {form, opening}
  const original = {a: 0.2, e: 0.8}
  const before = mouthPairValues(pair, original, 0.4, {gain: 3})
  const corrected = mouthPairValues(pair, {a: 1}, 0.4, {gain: 3, openingWeights: original})
  expect(corrected.ParamMouthOpenY).toBe(before.ParamMouthOpenY)
  expect(corrected.ParamMouthForm).not.toBe(before.ParamMouthForm)
})
it('should require an unambiguous complete pair rather than a lone opening', () => {
  expect(resolveMouthPair([opening])).toBeUndefined()
  expect(resolveMouthPair([opening, form, {...form}])).toBeUndefined()
  expect(resolveMouthPair([opening, form])).toEqual({form, opening})
})
it('should preserve round and wide forms while modulating opening and resetting silence', () => {
  const pair = {form, opening}
  expect(mouthPairValues(pair, 'a', 0.5, {})).toEqual({ParamMouthForm: 0, ParamMouthOpenY: 0.45})
  expect(mouthPairValues(pair, 'i', 0.5, {})).toEqual({ParamMouthForm: 0.9, ParamMouthOpenY: 0.275})
  expect(mouthPairValues(pair, 'o', 0.5, {})).toEqual({
    ParamMouthForm: -0.6,
    ParamMouthOpenY: 0.325,
  })
  expect(mouthPairValues(pair, 'o', 0, {})).toEqual({ParamMouthForm: 0, ParamMouthOpenY: 0})
  expect(mouthPairValues(pair, null, 1, {})).toEqual({ParamMouthForm: 0, ParamMouthOpenY: 0})
  expect(mouthPairValues(pair, 'o', 1, {inverted: true})).toEqual({
    ParamMouthForm: 0.6,
    ParamMouthOpenY: 0.65,
  })
})
it('should bound gain and values to the authored model ranges and reject nonfinite input', () => {
  const pair = {form: {...form, minimum: -0.4}, opening: {...opening, maximum: 0.6}}
  expect(mouthPairValues(pair, 'o', 1, {gain: 3})).toEqual({
    ParamMouthForm: -0.4,
    ParamMouthOpenY: 0.6,
  })
  expect(mouthPairValues(pair, 'o', NaN, {})).toEqual({ParamMouthForm: 0, ParamMouthOpenY: 0})
})

it('should round u at a smaller opening than o and distinguish e from i', () => {
  const pair = {form, opening}
  const u = mouthPairValues(pair, 'u', 1, {})
  const o = mouthPairValues(pair, 'o', 1, {})
  const e = mouthPairValues(pair, 'e', 1, {})
  const i = mouthPairValues(pair, 'i', 1, {})
  expect(u.ParamMouthForm).toBe(-0.8)
  expect(u.ParamMouthOpenY).toBeLessThan(o.ParamMouthOpenY!)
  expect(e.ParamMouthForm).toBeGreaterThan(0)
  expect(e.ParamMouthForm).toBeLessThan(i.ParamMouthForm!)
  expect(e.ParamMouthOpenY).toBeGreaterThan(i.ParamMouthOpenY!)
})

it('should preserve a partial round form while relaxing quiet speech toward neutral', () => {
  const values = mouthPairValues({form, opening}, 'o', 0.1, {})
  expect(values.ParamMouthOpenY).toBe(0.065)
  expect(values.ParamMouthForm).toBeGreaterThan(-0.4)
  expect(values.ParamMouthForm).toBeLessThan(0)
})

it('should soften a wide vowel without changing its opening or the other vowel poses', () => {
  const pair = {form, opening}
  const settings = {shapes: {i: {formScale: 0.5}}}
  expect(mouthPairValues(pair, 'i', 1, settings)).toEqual({
    ParamMouthForm: 0.45,
    ParamMouthOpenY: 0.55,
  })
  expect(mouthPairValues(pair, 'o', 1, settings)).toEqual(mouthPairValues(pair, 'o', 1, {}))
  expect(mouthPairValues(pair, 'i', 1, {})).toEqual({
    ParamMouthForm: 0.9,
    ParamMouthOpenY: 0.55,
  })
})

it('should narrow the opening for an aligned vowel even when the acoustic opening uses another vowel', () => {
  const pair = {form, opening}
  const settings = {shapes: {i: {formScale: 0.65, openingScale: 0.5}}}
  const wide = mouthPairValues(pair, 'i', 1, settings)
  expect(wide.ParamMouthForm).toBeCloseTo(0.585)
  expect(wide.ParamMouthOpenY).toBeCloseTo(0.275)
  const aligned = mouthPairValues(pair, 'i', 1, {...settings, openingWeights: {e: 1}})
  expect(aligned.ParamMouthOpenY).toBeCloseTo(0.325)
  expect(mouthPairValues(pair, 'a', 1, settings)).toEqual(mouthPairValues(pair, 'a', 1, {}))
})

it('should relax a nearly closed wide mouth continuously instead of holding the maximum smile', () => {
  const quiet = mouthPairValues({form, opening}, 'i', 0.1, {})
  expect(quiet.ParamMouthOpenY).toBeCloseTo(0.055)
  expect(quiet.ParamMouthForm).toBeGreaterThan(0)
  expect(quiet.ParamMouthForm).toBeLessThan(0.3)
  expect(mouthPairValues({form, opening}, 'i', 0, {}).ParamMouthForm).toBe(0)
})
it('should blend vowel coordinates rather than switch to the strongest pose', () => {
  const values = mouthPairValues({form, opening}, {a: 0.5, o: 0.5}, 1, {})
  expect(values.ParamMouthOpenY).toBeCloseTo(0.775)
  expect(values.ParamMouthForm).toBeCloseTo(-0.3)
})
