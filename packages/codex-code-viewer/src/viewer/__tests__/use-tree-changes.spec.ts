/** @vitest-environment jsdom */
import {cleanup, renderHook} from '@solidjs/testing-library'
import {createMemo, createSignal} from 'solid-js'
import {afterEach, expect, it, vi} from 'vitest'
import type {ChangedFile} from '../../shared/change-contracts'
import {useTreeChanges} from '../use-tree-changes'

const files: readonly ChangedFile[] = [
  {kind: 'modified', openable: true, path: 'src/main.ts'},
  {kind: 'added', openable: true, path: 'new/fresh.ts'},
  {kind: 'deleted', openable: true, path: 'old/gone.ts'},
]

const setup = () => {
  const onDeleted = vi.fn()
  const onOpen = vi.fn()
  const {result} = renderHook(() =>
    useTreeChanges({
      available: () => true,
      base: () => 'HEAD',
      files: () => files,
      onDeleted,
      onError: vi.fn(),
      onOpen,
      port: {call: vi.fn(), context: vi.fn(), start: vi.fn()},
      revision: () => 0,
      session: () => ({session: 'one', workspace: '/project'}),
      sources: () => [],
    }),
  )
  return {changes: result, onDeleted, onOpen}
}

afterEach(cleanup)

it('should expose Git statuses only in views that show changes', () => {
  const {changes} = setup()
  expect(changes.view()).toBe('all')
  expect(changes.files()).toEqual([])
  expect(changes.deletedPaths()).toEqual([])

  changes.select('all-with-changes')
  expect(changes.files()).toEqual(files)
  expect(changes.deletedPaths()).toEqual(['/project/old/gone.ts'])
  expect(changes.changedOnly()).toBe(false)

  changes.select('changes-only')
  expect(changes.files()).toEqual(files)
  expect(changes.changedOnly()).toBe(true)

  changes.select('all')
  expect(changes.files()).toEqual([])
  expect(changes.deletedPaths()).toEqual([])
  expect(changes.changedOnly()).toBe(false)
})

it('should keep the tree input stable when Git status changes in the all-files view', async () => {
  const [revision, setRevision] = createSignal(0)
  const readChanges = vi
    .fn()
    .mockResolvedValueOnce({available: true, base: 'HEAD', files: []})
    .mockResolvedValueOnce({available: true, base: 'origin/dev', files})
  const readTreeInput = vi.fn()
  const {result: changes} = renderHook(() => {
    const tree = useTreeChanges({
      available: () => undefined,
      base: () => undefined,
      files: () => undefined,
      onError: vi.fn(),
      onOpen: vi.fn(),
      port: {call: vi.fn(), context: vi.fn(), readChanges, start: vi.fn()},
      revision,
      session: () => ({session: 'one', workspace: '/project'}),
      sources: () => [],
    })
    createMemo(() => readTreeInput(tree.files()))
    return tree
  })

  await vi.waitFor(() => expect(changes.base()).toBe('HEAD'))
  const initial = changes.files()
  readTreeInput.mockClear()
  setRevision(1)
  await vi.waitFor(() => expect(changes.base()).toBe('origin/dev'))
  expect(readTreeInput).not.toHaveBeenCalled()
  expect(changes.files()).toBe(initial)

  changes.select('all-with-changes')
  expect(readTreeInput).toHaveBeenLastCalledWith(files)
})

it('should route a deleted Git row to its historical preview', () => {
  const {changes, onDeleted, onOpen} = setup()
  const deleted = {column: 1, line: 1, path: 'old/gone.ts'}
  const present = {column: 1, line: 1, path: 'src/main.ts'}
  changes.select('changes-only')
  changes.open(deleted)
  expect(onDeleted).toHaveBeenCalledExactlyOnceWith(deleted.path)
  expect(onOpen).not.toHaveBeenCalled()

  changes.open(present)
  expect(onOpen).toHaveBeenCalledExactlyOnceWith(present)
})
