import {describe, expect, it} from 'vitest'
import {findSelectMatch} from '../find-select-match'

const options = [
  {label: 'Alpha one', value: 'one'},
  {disabled: true, label: 'Alpha blocked', value: 'blocked'},
  {label: 'Alpha two', value: 'two'},
  {label: 'Beta', value: 'three'},
]
describe('findSelectMatch', () => {
  it.each([
    {current: 0, expected: 2, prefix: 'ALP'},
    {current: 2, expected: 0, prefix: 'alp'},
    {current: 0, expected: 2, prefix: 'aa'},
    {current: 0, expected: 3, prefix: 'B'},
    {current: 0, expected: undefined, prefix: ''},
    {current: 0, expected: undefined, prefix: 'missing'},
  ])('should match $prefix after index $current', ({current, expected, prefix}) => {
    expect(findSelectMatch(options, current, prefix)).toBe(expected)
  })
})
