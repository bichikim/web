import {clamp} from 'es-toolkit/math'

import type {PuppetParameter, PuppetParameterOption} from './document'

const orderedOptions = new WeakMap<readonly PuppetParameterOption[], boolean>()

const areOptionsOrdered = (options: readonly PuppetParameterOption[]) => {
  const cached = orderedOptions.get(options)
  if (cached !== undefined) {
    return cached
  }
  const ordered = options.every(
    ({value}, index) => index === 0 || options[index - 1]!.value < value,
  )
  orderedOptions.set(options, ordered)
  return ordered
}

const firstMatchingOption = (
  options: readonly PuppetParameterOption[],
  limit: number,
  matches: (value: number) => boolean,
) => {
  let start = 0
  let end = limit
  while (start < end) {
    const middle = Math.floor((start + end) / 2)
    if (matches(options[middle]!.value)) {
      end = middle
    } else {
      start = middle + 1
    }
  }
  return start
}

const getNearestOptionValue = ({defaultValue, options}: PuppetParameter, value: number) => {
  if (options === undefined) {
    return value
  }
  const [first] = options
  if (first === undefined) {
    return defaultValue
  }
  if (!Number.isFinite(value)) {
    return first.value
  }
  if (!areOptionsOrdered(options)) {
    return options.reduce(
      (nearest, option) =>
        Math.abs(option.value - value) < Math.abs(nearest - value) ? option.value : nearest,
      first.value,
    )
  }
  const upperIndex = firstMatchingOption(options, options.length, (candidate) => candidate >= value)
  const lower = options[upperIndex - 1]
  const upper = options[upperIndex]
  if (lower === undefined) {
    return first.value
  }
  const distance = value - lower.value
  if (upper !== undefined && upper.value - value < distance) {
    return upper.value
  }
  // With very large inputs, several lower choices can have the same rounded distance.
  // Keep the first of those, as the linear search did.
  const preceding = options[upperIndex - 2]
  return preceding !== undefined && value - preceding.value === distance
    ? options[
        firstMatchingOption(options, upperIndex - 1, (candidate) => value - candidate <= distance)
      ]!.value
    : lower.value
}

/** Limits `value` to the parameter's range, or wraps it there when the parameter repeats. */
export const boundParameterValue = (parameter: PuppetParameter, value: number) => {
  if (parameter.repeat !== true) {
    return clamp(value, parameter.minimum, parameter.maximum)
  }
  const span = parameter.maximum - parameter.minimum
  if (span === 0) {
    return parameter.minimum
  }
  const offset = (value - parameter.minimum) % span
  return parameter.minimum + (offset < 0 ? offset + span : offset)
}

/** Cubism 모션 표본을 페이드 전에 제한한다. 반복 범위의 양 끝은 그대로 유지한다. */
export const boundParameterSample = (parameter: PuppetParameter, value: number) => {
  if (parameter.repeat !== true) {
    return boundParameterValue(parameter, value)
  }
  const {minimum, maximum} = parameter
  const span = maximum - minimum
  if (span === 0) {
    return minimum
  }
  if (value < minimum) {
    return maximum - ((minimum - value) % span)
  }
  return value > maximum ? minimum + ((value - maximum) % span) : value
}

type RepeatRanges = ReadonlyArray<readonly [number, number] | undefined>

const repeatRanges = new WeakMap<
  ReadonlyArray<PuppetParameter>,
  WeakMap<ReadonlyArray<string>, RepeatRanges>
>()

/** Repeat ranges for keyform sampling; immutable definitions and binding IDs share metadata. */
export const getRepeatRanges = (
  parameterIds: ReadonlyArray<string>,
  parameters: ReadonlyArray<PuppetParameter> | undefined,
): RepeatRanges => {
  if (parameters === undefined) {
    return parameterIds.map(() => undefined)
  }
  let byBinding = repeatRanges.get(parameters)
  if (byBinding === undefined) {
    byBinding = new WeakMap()
    repeatRanges.set(parameters, byBinding)
  }
  const cached = byBinding.get(parameterIds)
  if (cached !== undefined) {
    return cached
  }
  const ranges = parameterIds.map((id): readonly [number, number] | undefined => {
    const parameter = parameters?.find((candidate) => candidate.id === id)
    return parameter?.repeat === true ? [parameter.minimum, parameter.maximum] : undefined
  })
  byBinding.set(parameterIds, ranges)
  return ranges
}

export const resolveParameterValue = (parameter: PuppetParameter, value: number | undefined) => {
  const finiteValue =
    value === undefined || !Number.isFinite(value) ? parameter.defaultValue : value
  return getNearestOptionValue(parameter, boundParameterValue(parameter, finiteValue))
}
