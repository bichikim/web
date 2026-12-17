import {describe, expect, test} from 'vitest'
import type {PuppetParameter} from '../document'
import {boundParameterSample, getRepeatRanges, resolveParameterValue} from '../parameter-value'

const angle: PuppetParameter = {
  defaultValue: 0,
  id: 'angle',
  maximum: 360,
  minimum: 0,
  name: 'Angle',
  repeat: true,
}

describe('getRepeatRanges', () => {
  test('should reuse immutable repeat metadata while retaining binding order and missing IDs', () => {
    const parameters = [angle, {...angle, id: 'linear', repeat: false}]
    const ids = ['linear', 'angle', 'missing', 'angle']
    const ranges = getRepeatRanges(ids, parameters)
    expect(ranges).toEqual([undefined, [0, 360], undefined, [0, 360]])
    expect(getRepeatRanges(ids, parameters)).toBe(ranges)
    expect(getRepeatRanges([...ids], parameters)).toEqual(ranges)
  })

  test('should read replacement definitions without changing a previous range snapshot', () => {
    const ids = ['angle']
    const parameters = [angle]
    const before = getRepeatRanges(ids, parameters)
    expect(getRepeatRanges(ids, [{...angle, maximum: 180, minimum: -180}])).toEqual([[-180, 180]])
    expect(getRepeatRanges(ids, [{...angle, repeat: false}])).toEqual([undefined])
    expect(getRepeatRanges(ids, parameters)).toBe(before)
    expect(before).toEqual([[0, 360]])
  })

  test('should retain the first matching definition when parameter IDs are duplicated', () => {
    const ids = ['angle']
    expect(getRepeatRanges(ids, [angle, {...angle, maximum: 90}])).toEqual([[0, 360]])
    expect(getRepeatRanges(ids, [{...angle, repeat: false}, angle])).toEqual([undefined])
  })

  test('should preserve missing-definition and empty-binding results', () => {
    expect(getRepeatRanges(['angle', 'missing'], undefined)).toEqual([undefined, undefined])
    expect(getRepeatRanges([], [angle])).toEqual([])
  })
})

describe('boundParameterSample', () => {
  test.each([
    {expected: 1, value: -2},
    {expected: 0.75, value: -0.25},
    {expected: 0, value: 0},
    {expected: 1, value: 1},
    {expected: 0.25, value: 1.25},
    {expected: 0, value: 2},
  ])('should preserve inclusive repeat endpoints for sample $value', ({value, expected}) => {
    const parameter = {
      defaultValue: 0,
      id: 'repeat',
      maximum: 1,
      minimum: 0,
      name: 'Repeat',
      repeat: true,
    }
    expect(boundParameterSample(parameter, value)).toBe(expected)
  })
})

test.each([
  {expected: 0, value: -2},
  {expected: 0.25, value: 0.25},
  {expected: 1, value: 2},
])('should clamp a nonrepeating motion sample $value', ({value, expected}) => {
  expect(
    boundParameterSample({defaultValue: 0, id: 'p', maximum: 1, minimum: 0, name: 'P'}, value),
  ).toBe(expected)
})

test('should resolve a fixed repeat range to its only value', () => {
  const fixed = {...angle, defaultValue: 5, maximum: 5, minimum: 5}

  expect(resolveParameterValue(fixed, 15)).toBe(5)
  expect(resolveParameterValue(fixed, undefined)).toBe(5)
})

test('should use the start of the cycle for a resolved repeat endpoint', () => {
  const repeat = {...angle, maximum: 1}
  expect(boundParameterSample(repeat, -2)).toBe(1)
  expect(resolveParameterValue(repeat, -2)).toBe(0)
  expect(resolveParameterValue(repeat, 1)).toBe(0)
})

describe('resolveParameterValue with discrete options', () => {
  const parameter: PuppetParameter = {
    ...angle,
    defaultValue: 3,
    maximum: 10,
    minimum: -3,
    options: [
      {label: 'A', value: -2},
      {label: 'B', value: 3},
      {label: 'C', value: 9},
    ],
    repeat: false,
  }

  test.each([
    {expected: -2, value: -5},
    {expected: -2, value: 0.5},
    {expected: 3, value: 0.51},
    {expected: 3, value: 3},
    {expected: 3, value: 6},
    {expected: 9, value: 6.01},
    {expected: 9, value: 12},
    {expected: 3, value: undefined},
    {expected: 3, value: Number.NaN},
  ])('should select $expected for $value', ({expected, value}) => {
    expect(resolveParameterValue(parameter, value)).toBe(expected)
  })

  test('should preserve first-choice ties for direct callers with unordered options', () => {
    const options = [parameter.options![2]!, parameter.options![0]!, parameter.options![1]!]
    expect(resolveParameterValue({...parameter, options}, 6)).toBe(9)
    expect(options.map(({value}) => value)).toEqual([9, -2, 3])
  })

  test('should retain the earliest choice when floating-point rounding ties several distances', () => {
    const boundary = 4e16
    expect(resolveParameterValue({...parameter, maximum: boundary}, boundary)).toBe(9)
    const options = [0, 1, 2].map((value) => ({label: String(value), value}))
    expect(
      resolveParameterValue({...parameter, defaultValue: 0, maximum: boundary, options}, boundary),
    ).toBe(0)
  })
})
