import {cva, cx} from 'class-variance-authority'
import {createEffect, createSignal, type JSX, Show, splitProps, untrack} from 'solid-js'
import {CONTROL_HEIGHT_CLASSES, CONTROL_PADDING_CLASSES} from '../control-size-classes'
import {clampOptionalBounds} from './clamp-optional-bounds'
import {type NumberInputRange, useNumberInputGesture} from './use-number-input-gesture'
import {normalizePasteNumericInput} from '@winter-love/supertonic/normalize-paste-numeric-input'

const DEFAULT_STEP = 1
const EXTRA_PRECISION_DIGITS = 6
const MAX_PRECISION_DIGITS = 12
const NUMBER_INPUT_CLASSES = cva(
  'inline-flex box-border min-w-0 max-w-full overflow-hidden rounded-control border border-solid border-border ' +
    'bg-surface text-foreground transition-[border-color,box-shadow] duration-160 ' +
    'focus-within:border-highlight focus-within:shadow-focus motion-reduce:transition-none',
  {
    defaultVariants: {size: 'small'},
    variants: {
      size: CONTROL_HEIGHT_CLASSES,
    },
  },
)
const ARROW_CLASS =
  'grid h-full w-7 shrink-0 place-items-center border-0 bg-transparent p-0 text-muted-foreground ' +
  'outline-none transition-[background-color,color] duration-160 ' +
  '[&:not(:disabled):hover]:bg-surface-interactive [&:not(:disabled):hover]:text-foreground ' +
  'focus-visible:bg-surface-interactive focus-visible:text-foreground ' +
  'disabled:cursor-not-allowed disabled:opacity-45 motion-reduce:transition-none'
const INPUT_CLASS =
  'box-border min-w-0 w-full border-0 bg-transparent px-2 text-center text-base ' +
  'leading-5 font-bold tabular-nums text-foreground outline-none cursor-ew-resize ' +
  'touch-pan-y [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none ' +
  '[&::-webkit-outer-spin-button]:appearance-none disabled:cursor-not-allowed disabled:opacity-45'
const INPUT_SIZE_CLASSES = {
  medium: `h-auto ${CONTROL_PADDING_CLASSES.medium}`,
  small: `h-auto ${CONTROL_PADDING_CLASSES.small}`,
} as const
const UNIT_CLASS =
  'pointer-events-none absolute inset-y-0 right-2 grid place-items-center text-sm leading-5 ' +
  'font-bold text-muted-foreground'

type NativeInputProps = Omit<
  JSX.InputHTMLAttributes<HTMLInputElement>,
  | 'aria-label'
  | 'class'
  | 'disabled'
  | 'max'
  | 'min'
  | 'onChange'
  | 'onInput'
  | 'onKeyDown'
  | 'readOnly'
  | 'size'
  | 'step'
  | 'type'
  | 'value'
>

export interface PNumberInputProps extends NativeInputProps {
  readonly 'aria-label': string
  readonly class?: string
  readonly decrementLabel?: string
  readonly disabled?: boolean
  readonly incrementLabel?: string
  readonly max?: number
  readonly min?: number
  readonly onInputValueChange?: (value: string) => void
  readonly onKeyDown?: JSX.EventHandler<HTMLInputElement, KeyboardEvent>
  readonly onValueChange?: (value: number) => void
  readonly parseInput?: (value: string) => number | undefined
  readonly readOnly?: boolean
  readonly size?: 'medium' | 'small'
  readonly step?: number
  readonly unit?: string
  readonly type?: 'number' | 'text'
  readonly value?: number | string
}

const toFiniteNumber = (value: number | undefined): number | undefined =>
  value !== undefined && Number.isFinite(value) ? value : undefined

const parseValue = (
  value: number | string | undefined,
  normalizeFullwidth = false,
  parseInput?: PNumberInputProps['parseInput'],
): number | undefined => {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : undefined
  }

  if (value === undefined || value.trim() === '') {
    return undefined
  }

  if (parseInput !== undefined) {
    return toFiniteNumber(parseInput(value))
  }

  const parsed = Number(normalizeFullwidth ? normalizePasteNumericInput(value) : value)
  return Number.isFinite(parsed) ? parsed : undefined
}

const decimalPlaces = (value: number): number => {
  const [, decimalPart] = value.toString().split('.')
  return decimalPart?.length ?? 0
}

const snapToStep = (value: number, step: number, min: number | undefined): number => {
  const base = min ?? 0
  const snapped = base + Math.round((value - base) / step) * step
  return Number(
    snapped.toFixed(Math.min(decimalPlaces(step) + EXTRA_PRECISION_DIGITS, MAX_PRECISION_DIGITS)),
  )
}

const normalizeValue = (
  value: number,
  step: number,
  min: number | undefined,
  max: number | undefined,
): number => {
  const snapped = snapToStep(value, step, min)
  const bounded = clampOptionalBounds(snapped, min, max)
  return Object.is(bounded, -0) ? 0 : bounded
}

const getStep = (step: number | undefined): number =>
  step !== undefined && Number.isFinite(step) && step > 0 ? step : DEFAULT_STEP

const getRange = (min: number | undefined, max: number | undefined) => {
  const lowerBound = toFiniteNumber(min)
  const upperBound = toFiniteNumber(max)

  return {
    max: upperBound,
    min: lowerBound,
  }
}

const handleNumberInputKeyDown = (
  event: Parameters<JSX.EventHandler<HTMLInputElement, KeyboardEvent>>[0],
  handler: JSX.EventHandler<HTMLInputElement, KeyboardEvent> | undefined,
  shouldStep: boolean,
  changeByStep: (direction: -1 | 1) => void,
) => {
  handler?.(event)

  if (
    event.defaultPrevented ||
    event.isComposing ||
    !shouldStep ||
    event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey
  ) {
    return
  }

  if (event.key === 'ArrowUp') {
    event.preventDefault()
    changeByStep(1)
    return
  }

  if (event.key === 'ArrowDown') {
    event.preventDefault()
    changeByStep(-1)
  }
}

export const PNumberInput = (props: PNumberInputProps) => {
  const [local, rest] = splitProps(props, [
    'aria-label',
    'class',
    'decrementLabel',
    'disabled',
    'incrementLabel',
    'max',
    'min',
    'onInputValueChange',
    'onKeyDown',
    'onValueChange',
    'parseInput',
    'readOnly',
    'size',
    'step',
    'type',
    'unit',
    'value',
  ])
  const [uncontrolledValue, setUncontrolledValue] = createSignal(
    untrack(() => (local.value === undefined ? String(local.min ?? 0) : String(local.value))),
  )
  const parseDraft = (value: string | number | undefined) =>
    parseValue(value, local.type === 'text', local.parseInput)
  const getInputValue = () => parseDraft(local.value ?? uncontrolledValue())
  const [lastValue, setLastValue] = createSignal<number | null>(
    untrack(() => getInputValue() ?? null),
  )
  createEffect(() => {
    const currentValue = getInputValue()
    if (currentValue !== undefined) {
      setLastValue(currentValue)
    }
  })
  const getSize = () => local.size ?? 'small'
  const getReadOnly = () =>
    local.readOnly ?? (local.value !== undefined && local.onInputValueChange === undefined)
  const getBounds = (): NumberInputRange => getRange(local.min, local.max)
  const getCurrentValue = () => {
    const bounds = getBounds()
    const currentValue = getInputValue()
    return normalizeValue(
      currentValue ?? lastValue() ?? 0,
      getStep(local.step),
      bounds.min,
      bounds.max,
    )
  }
  const emitValue = (value: number) => {
    const bounds = getBounds()
    const nextValue = normalizeValue(value, getStep(local.step), bounds.min, bounds.max)

    setLastValue(nextValue)
    if (local.value === undefined) {
      setUncontrolledValue(String(nextValue))
    }
    local.onValueChange?.(nextValue)
  }
  const changeByStep = (direction: -1 | 1) => {
    emitValue(getCurrentValue() + direction * getStep(local.step))
  }

  const handleInput: JSX.EventHandler<HTMLInputElement, InputEvent> = (event) => {
    const nextValue = event.currentTarget.value
    const parsedValue = parseDraft(nextValue)
    if (parsedValue !== undefined) {
      setLastValue(parsedValue)
    }
    if (local.value === undefined) {
      setUncontrolledValue(nextValue)
    }
    local.onInputValueChange?.(nextValue)
  }
  const handleKeyDown: JSX.EventHandler<HTMLInputElement, KeyboardEvent> = (event) =>
    handleNumberInputKeyDown(
      event,
      local.onKeyDown,
      local.type === 'text' && !getReadOnly() && !local.disabled,
      changeByStep,
    )
  const gesture = useNumberInputGesture({
    getRange: getBounds,
    getStep: () => getStep(local.step),
    getValue: getCurrentValue,
    onValueChange: emitValue,
  })

  return (
    <div class={NUMBER_INPUT_CLASSES({class: local.class, size: getSize()})}>
      <button
        aria-label={local.decrementLabel ?? `Decrease ${local['aria-label']}`}
        class={cx(ARROW_CLASS, 'border-r border-solid border-border')}
        disabled={local.disabled}
        onClick={() => changeByStep(-1)}
        type="button"
      >
        <span aria-hidden="true" class="i-tabler-chevron-left size-4" />
      </button>
      <span class="relative min-w-0 flex-1">
        <input
          {...rest}
          aria-label={local['aria-label']}
          aria-valuemax={local.type === 'text' ? local.max : undefined}
          aria-valuemin={local.type === 'text' ? local.min : undefined}
          aria-valuenow={local.type === 'text' ? getInputValue() : undefined}
          class={cx(
            INPUT_CLASS,
            INPUT_SIZE_CLASSES[getSize()],
            local.unit && 'pr-8',
            gesture.dragging() && 'select-none',
          )}
          disabled={local.disabled}
          max={local.type === 'text' ? undefined : local.max}
          min={local.type === 'text' ? undefined : local.min}
          onKeyDown={handleKeyDown}
          onClick={gesture.handleClick}
          onInput={handleInput}
          onLostPointerCapture={gesture.handleLostPointerCapture}
          onPointerCancel={gesture.handlePointerCancel}
          onPointerDown={gesture.handlePointerDown}
          onPointerMove={gesture.handlePointerMove}
          onPointerUp={gesture.handlePointerUp}
          role={local.type === 'text' ? 'spinbutton' : undefined}
          readOnly={getReadOnly()}
          step={local.type === 'text' ? undefined : local.step}
          type={local.type ?? 'number'}
          value={local.value === undefined ? uncontrolledValue() : local.value}
        />
        <Show when={local.unit}>
          {(unit) => (
            <span aria-hidden="true" class={UNIT_CLASS}>
              {unit()}
            </span>
          )}
        </Show>
      </span>
      <button
        aria-label={local.incrementLabel ?? `Increase ${local['aria-label']}`}
        class={cx(ARROW_CLASS, 'border-l border-solid border-border')}
        disabled={local.disabled}
        onClick={() => changeByStep(1)}
        type="button"
      >
        <span aria-hidden="true" class="i-tabler-chevron-right size-4" />
      </button>
    </div>
  )
}
