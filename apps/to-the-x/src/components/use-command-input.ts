import {type CommandSuggestion, commandSuggestions} from './command-suggestions'
import {type Accessor, createEffect, createMemo, createSignal} from 'solid-js'
import type {CommandField, CommandOption, CommandValues} from './command'
import type {CommandTargetSelection} from './command-selection'
import {normalizeCommandNumber, stepCommandNumber, validCommandNumber} from './valid-command-number'

export interface CommandBlock {
  readonly key: keyof CommandValues
  readonly value: string
  readonly label: string
  readonly fromView?: true
}
export type CommandInputFieldsAfterChange = (
  key: keyof CommandValues,
  value: string,
) => readonly CommandField[]
export interface CommandInputOptions {
  readonly fields: Accessor<readonly CommandField[]>
  readonly fieldsAfterChange: CommandInputFieldsAfterChange
  readonly values: Accessor<CommandValues>
  readonly selection: Accessor<CommandTargetSelection | undefined>
  readonly selectionRevision?: Accessor<number | undefined>
  readonly targets?: Accessor<readonly CommandOption[]>
  readonly onChange: (key: keyof CommandValues, value: string) => void
  readonly onReadyChange?: (ready: boolean) => void
}
const blockFor = (blocks: readonly CommandBlock[], field: CommandField) =>
  blocks.find(
    (block) =>
      block.key === field.key &&
      (field.number === undefined
        ? field.options.some((option) => option.value === block.value)
        : validCommandNumber(field.number, block.value)),
  )
const completedFields = (
  fields: readonly CommandField[],
  values: CommandValues,
  blocks: readonly CommandBlock[],
): boolean => fields.every((entry) => blockFor(blocks, entry)?.value === values[entry.key])
const inputOption = (
  field: CommandField | undefined,
  text: string,
  candidates: readonly CommandSuggestion[],
  index: number,
): CommandSuggestion | undefined =>
  field?.number === undefined
    ? candidates[index]
    : validCommandNumber(field.number, text)
      ? {
          group: field.label,
          key: field.key,
          label: normalizeCommandNumber(field.number, text),
          value: normalizeCommandNumber(field.number, text),
        }
      : undefined
const selectionIdentity = (
  target: CommandTargetSelection | undefined,
  revision: number | undefined,
): string | undefined =>
  target === undefined ? undefined : `${target.value}:${target.part?.value ?? ''}:${revision ?? 0}`
const replaceBlock = (
  blocks: readonly CommandBlock[],
  next: CommandBlock,
): readonly CommandBlock[] =>
  blocks.some((block) => block.key === next.key)
    ? blocks.map((block) => (block.key === next.key ? next : block))
    : [...blocks, next]
const commandField = (
  options: CommandInputOptions,
  blocks: readonly CommandBlock[],
  key: keyof CommandValues | null,
): CommandField | undefined => {
  if (key === null) {
    return options.fields().find((entry) => blockFor(blocks, entry) === undefined)
  }
  const field = options.fields().find((entry) => entry.key === key)
  if (field !== undefined) {
    return field
  }
  return key === 'target'
    ? {key: 'target', label: '대상', options: options.targets?.() ?? []}
    : undefined
}
const searchField = (
  pending: CommandField | undefined,
  fields: readonly CommandField[],
  text: string,
): CommandField | undefined => {
  const number = pending?.number
  const value = text.trim()
  if (number === undefined || value === '' || (number.unit === 'daily' && value === '.')) {
    return pending
  }
  return Number.isFinite(Number(value))
    ? pending
    : (fields.find((entry) => entry.key === 'action') ?? pending)
}

const isBasePart = (block: CommandBlock): block is CommandBlock & {key: 'building' | 'module'} =>
  block.key === 'building' || block.key === 'module'
const PART_ACTIONS: Readonly<Record<'building' | 'module', readonly string[]>> = {
  building: ['manage-facility'],
  module: ['module', 'dismantle-module', 'toggle-module'],
}
const scopedField = (field: CommandField, blocks: readonly CommandBlock[]): CommandField => {
  const part = blocks.find(isBasePart)
  if (field.key !== 'action' || part === undefined) {
    return field
  }
  return {
    ...field,
    options: field.options.filter(({value}) => PART_ACTIONS[part.key].includes(value)),
  }
}

const inputFields = (
  options: CommandInputOptions,
  blocks: readonly CommandBlock[],
  editing: keyof CommandValues | null,
  text: string,
): readonly CommandField[] => {
  const field = searchField(commandField(options, blocks, editing), options.fields(), text)
  if (field === undefined) {
    return []
  }
  const initial =
    editing === null &&
    field.key === 'action' &&
    !blocks.some((block) => block.key === 'action' || block.key === 'target')
  const scoped = scopedField(field, blocks)
  return initial
    ? [scoped, {key: 'target', label: '대상', options: options.targets?.() ?? []}]
    : [scoped]
}

const retainedBlocks = (blocks: readonly CommandBlock[], fields: readonly CommandField[]) =>
  blocks.filter(
    (block) => block.key === 'target' || fields.some((entry) => entry.key === block.key),
  )

const updateBlock = (blocks: readonly CommandBlock[], next: CommandBlock, clearViewPart?: true) => {
  const targetChanged =
    next.key === 'target' &&
    blocks.some((block) => block.key === 'target' && block.value !== next.value)
  const kept = blocks.filter(
    (block) => !isBasePart(block) || (!targetChanged && (!clearViewPart || !block.fromView)),
  )
  return replaceBlock(kept, next)
}

const watchViewSelection = (
  options: Pick<CommandInputOptions, 'selection' | 'selectionRevision'>,
  apply: (target: CommandTargetSelection) => void,
) => {
  const key = () => selectionIdentity(options.selection(), options.selectionRevision?.())
  createEffect(key, () => {
    const target = options.selection()
    if (target !== undefined) {
      apply(target)
    }
  })
}

export const useCommandInput = (options: CommandInputOptions) => {
  const [text, setText] = createSignal('')
  const [blocks, setBlocks] = createSignal<readonly CommandBlock[]>([])
  const [editing, setEditing] = createSignal<keyof CommandValues | null>(null)
  const [expanded, setExpanded] = createSignal(false)
  const [index, setIndex] = createSignal(0)
  const fields = createMemo(() => inputFields(options, blocks(), editing(), text()))
  const field = () => fields()[0]
  const candidates = createMemo(() =>
    commandSuggestions(fields(), text(), options.targets?.() ?? []),
  )
  const current = () => Math.min(index(), Math.max(0, candidates().length - 1))
  const completed = createMemo(() => completedFields(options.fields(), options.values(), blocks()))
  const ready = createMemo(() => editing() === null && text().trim() === '' && completed())
  const opened = createMemo(
    () => expanded() && (field()?.number !== undefined || candidates().length > 0),
  )
  createEffect(ready, (complete) => {
    options.onReadyChange?.(complete)
  })
  const edit = (value: string) => {
    setText(value)
    setIndex(0)
    setExpanded(true)
  }
  const choose = (key: keyof CommandValues, option: CommandOption, clearViewPart?: true) => {
    options.onChange(key, option.value)
    const next: CommandBlock = {key, label: option.label, value: option.value}
    setBlocks((previous) => updateBlock(previous, next, clearViewPart))
    setIndex(0)
  }
  watchViewSelection(options, (target) => {
    const {part} = target
    if (part !== undefined) {
      options.onChange('target', target.value)
      options.onChange(part.key, part.value)
      setBlocks([
        {key: 'target', label: target.label, value: target.value},
        {fromView: true, key: part.key, label: part.label, value: part.value},
      ])
      setEditing(null)
      setText('')
      setIndex(0)
      setExpanded(false)
      return
    }
    const replacingTarget =
      field()?.key === 'target' ||
      blocks().some((block) => block.fromView && block.key === editing())
    choose('target', target, true)
    if (target.group === '모함') {
      setExpanded(false)
    }
    if (replacingTarget) {
      setEditing(null)
      setText('')
    }
  })
  const commit = (option: CommandSuggestion) => {
    const {key} = option
    const fieldsForOption = options.fieldsAfterChange(key, option.value)
    choose(key, option)
    setBlocks((previous) => retainedBlocks(previous, fieldsForOption))
    setEditing(null)
    setExpanded(true)
  }
  const complete = (option: CommandSuggestion) => {
    commit(option)
    setText('')
  }
  const editBlock = (key: keyof CommandValues) => {
    setEditing(key)
    edit(
      commandField(options, blocks(), key)?.number === undefined
        ? ''
        : (blocks().find((block) => block.key === key)?.value ?? ''),
    )
  }
  const removeBlock = (key: keyof CommandValues) => {
    if (key === 'target') {
      options.onChange('target', '')
    }
    setBlocks((previous) =>
      previous.filter((block) => block.key !== key && (key !== 'target' || !isBasePart(block))),
    )
    setEditing(null)
    edit('')
  }
  const close = () => {
    setExpanded(false)
    setEditing(null)
    setText('')
  }
  const accept = () => {
    const option = inputOption(field(), text(), candidates(), current())
    if (option !== undefined) {
      complete(option)
    }
  }
  const keyDown = (event: KeyboardEvent) => {
    if (event.isComposing) {
      return
    }
    if (event.key === 'Escape') {
      close()
      return
    }
    if (event.key === 'Backspace' && text() === '') {
      const key = editing() ?? blocks().at(-1)?.key
      if (key !== undefined) {
        event.preventDefault()
        removeBlock(key)
      }
      return
    }
    if (!ready() && event.key === 'Enter') {
      event.preventDefault()
      accept()
    }
  }
  const stepNumber = (direction: number) => {
    const range = field()?.number
    if (range === undefined || range.max < range.min) {
      return
    }
    edit(stepCommandNumber(range, text(), direction))
  }
  return {
    blocks,
    candidates,
    complete,
    current,
    edit,
    editBlock,
    editing,
    field,
    hide: () => setExpanded(false),
    highlight: (position: number) => {
      setIndex(position)
      setExpanded(true)
    },
    keyDown,
    open: () => setExpanded(true),
    opened,
    removeBlock,
    stepNumber,
    text,
  }
}
