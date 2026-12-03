/** @vitest-environment jsdom */
import {createRoot, createSignal} from 'solid-js'
import {waitFor} from '@solidjs/testing-library'
import {afterEach, expect, it, vi} from 'vitest'
import {useWorkspaceChanges} from '../use-workspace-changes'
import type {ViewerConnection} from '../../shared/contracts'
import type {WorkspaceChanges} from '../../shared/change-contracts'

const disposals: Array<() => void> = []
afterEach(() => disposals.splice(0).forEach((dispose) => dispose()))
it('should retain Git metadata when the same workspace connection object is refreshed', async () => {
  const fixture = createRoot((dispose) => {
    disposals.push(dispose)
    const [session, update] = createSignal<ViewerConnection>({
      session: 'one',
      workspace: '/project',
    })
    const changes = useWorkspaceChanges({
      onError: vi.fn(),
      port: {
        call: vi.fn(),
        context: vi.fn(),
        readChanges: vi.fn().mockResolvedValue({
          available: true,
          base: 'HEAD',
          files: [{kind: 'modified', openable: true, path: 'file.ts'}],
        }),
        start: vi.fn(),
      },
      revision: () => 0,
      session,
      sources: () => [],
    })
    return {changes, update}
  })
  await waitFor(() => expect(fixture.changes.available()).toBe(true))
  fixture.update({session: 'one', workspace: '/project'})
  expect(fixture.changes.available()).toBe(true)
  expect(fixture.changes.files()).toHaveLength(1)
})

it('should reuse tree changes for an identical Git snapshot and publish a changed file status', async () => {
  const initial: WorkspaceChanges = {
    available: true,
    base: 'HEAD',
    files: [{kind: 'modified', openable: true, path: 'file.ts'}],
  }
  const repeated = Promise.withResolvers<WorkspaceChanges>()
  const changed = Promise.withResolvers<WorkspaceChanges>()
  const followUp = Promise.withResolvers<void>()
  const readChanges = vi
    .fn()
    .mockResolvedValueOnce(initial)
    .mockReturnValueOnce(repeated.promise)
    .mockImplementationOnce(() => {
      followUp.resolve()
      return changed.promise
    })
  const fixture = createRoot((dispose) => {
    disposals.push(dispose)
    const [revision, change] = createSignal(0)
    const changes = useWorkspaceChanges({
      onError: vi.fn(),
      port: {call: vi.fn(), context: vi.fn(), readChanges, start: vi.fn()},
      revision,
      session: () => ({session: 'one', workspace: '/project'}),
      sources: () => [],
    })
    return {change, changes}
  })
  await waitFor(() => expect(fixture.changes.available()).toBe(true))
  const files = fixture.changes.files()
  fixture.change(1)
  fixture.change(2)
  repeated.resolve(structuredClone(initial))
  await followUp.promise
  expect(fixture.changes.files()).toBe(files)

  changed.resolve({...initial, files: [{...initial.files[0], kind: 'deleted'}]})
  await waitFor(() => expect(fixture.changes.files()[0]?.kind).toBe('deleted'))
})

it('should read Git status when the tree becomes visible after hidden changes', () => {
  const readChanges = vi.fn().mockResolvedValue({available: true, base: 'HEAD', files: []})
  const {change, show} = createRoot((dispose) => {
    disposals.push(dispose)
    const [revision, change] = createSignal(0)
    const [visible, show] = createSignal(false)
    useWorkspaceChanges({
      onError: vi.fn(),
      port: {call: vi.fn(), context: vi.fn(), readChanges, start: vi.fn()},
      revision,
      session: () => ({session: 'one', workspace: '/project'}),
      sources: () => [],
      visible,
    })
    return {change, show}
  })
  change(1)
  expect(readChanges).not.toHaveBeenCalled()
  show(true)
  expect(readChanges).toHaveBeenCalledExactlyOnceWith('one')
  show(false)
  change(2)
  expect(readChanges).toHaveBeenCalledOnce()
})

it('should combine file events received during a Git status read into one follow-up', async () => {
  const completed = Promise.withResolvers<{available: boolean; base: string; files: []}>()
  const followUp = Promise.withResolvers<void>()
  const readChanges = vi
    .fn()
    .mockReturnValueOnce(completed.promise)
    .mockImplementationOnce(async () => {
      followUp.resolve()
      return {available: true, base: 'latest', files: []}
    })
  const fixture = createRoot((dispose) => {
    disposals.push(dispose)
    const [revision, change] = createSignal(0)
    const changes = useWorkspaceChanges({
      onError: vi.fn(),
      port: {call: vi.fn(), context: vi.fn(), readChanges, start: vi.fn()},
      revision,
      session: () => ({session: 'first', workspace: '/project'}),
      sources: () => [],
    })
    return {change, changes}
  })
  for (let index = 1; index <= 20; index += 1) {
    fixture.change(index)
  }
  expect(readChanges).toHaveBeenCalledOnce()
  completed.resolve({available: true, base: 'initial', files: []})
  await followUp.promise
  await waitFor(() => expect(fixture.changes.base()).toBe('latest'))
  expect(readChanges).toHaveBeenCalledTimes(2)
})
