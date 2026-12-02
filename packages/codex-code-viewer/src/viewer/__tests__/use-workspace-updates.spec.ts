import {createRoot, createSignal} from 'solid-js'
import {afterEach, describe, expect, it, vi} from 'vitest'
import type {ViewerPort} from '../types'
import type {WorkspaceChange} from '../../shared/workspace-update'
import {useWorkspaceUpdates} from '../use-workspace-updates'
import {initial as session} from './fixtures/viewer'

describe('useWorkspaceUpdates', () => {
  let dispose: () => void = () => {}
  afterEach(() => dispose())
  it('should retain changes while editing or loading and refresh once when unblocked', async () => {
    const listeners: ((change?: WorkspaceChange) => void)[] = []
    const stop = vi.fn(async () => {})
    const port: ViewerPort = {
      call: vi.fn(),
      context: vi.fn(),
      start: vi.fn(),
      watch: vi.fn(async (_session, receive) => {
        listeners.push(receive)
        return stop
      }),
    }
    const refresh = vi.fn(async () => {})
    const root = createRoot((cleanup) => {
      dispose = cleanup
      const [blocked, setBlocked] = createSignal(true)
      const revision = useWorkspaceUpdates({
        blocked,
        port,
        refresh,
        report: vi.fn(),
        session: () => session,
      })
      return {revision, setBlocked}
    })
    listeners[0]()
    listeners[0]()
    expect(root.revision.workspaceRevision()).toBe(2)
    expect(refresh).not.toHaveBeenCalled()
    root.setBlocked(false)
    expect(refresh).toHaveBeenCalledOnce()
    await Promise.resolve()
    dispose()
    expect(stop).toHaveBeenCalledOnce()
    listeners[0]()
    expect(root.revision.workspaceRevision()).toBe(2)
  })
  it('should refresh the current path independently from the tree and Git comparisons', () => {
    const subscription: {receive?: (change?: WorkspaceChange) => void} = {}
    const port: ViewerPort = {
      call: vi.fn(),
      context: vi.fn(),
      start: vi.fn(),
      watch: vi.fn(async (_session, receive) => {
        subscription.receive = receive
        return async () => {}
      }),
    }
    const refresh = vi.fn(async () => {})
    const updates = createRoot((cleanup) => {
      dispose = cleanup
      return useWorkspaceUpdates({
        blocked: () => false,
        port,
        refresh,
        report: vi.fn(),
        session: () => session,
      })
    })
    const change = {baseline: false, paths: ['other.tsx'], status: true, tree: false}
    subscription.receive?.(change)
    expect(updates.changesRevision()).toBe(1)
    expect(updates.treeRevision()).toBe(0)
    expect(updates.baselineRevision()).toBe(0)
    expect(refresh).not.toHaveBeenCalled()

    subscription.receive?.({...change, baseline: true, paths: []})
    subscription.receive?.({...change, paths: [session.document.location.path], tree: true})
    expect(updates.baselineRevision()).toBe(1)
    expect(updates.treeRevision()).toBe(1)
    expect(refresh).toHaveBeenCalledExactlyOnceWith()
    subscription.receive?.({...change, paths: null})
    expect(refresh).toHaveBeenLastCalledWith('check')
  })
  it('should release a subscription that finishes after the session changes', async () => {
    const subscribed = Promise.withResolvers<() => Promise<void>>()
    const stop = vi.fn(async () => {})
    const port: ViewerPort = {
      call: vi.fn(),
      context: vi.fn(),
      start: vi.fn(),
      watch: vi.fn(() => subscribed.promise),
    }
    const report = vi.fn()
    const change = createRoot((cleanup) => {
      dispose = cleanup
      const [current, setCurrent] = createSignal<typeof session | null>(session)
      useWorkspaceUpdates({blocked: () => false, port, refresh: vi.fn(), report, session: current})
      return setCurrent
    })
    change(null)
    subscribed.resolve(stop)
    await subscribed.promise
    await Promise.resolve()
    expect(stop).toHaveBeenCalledOnce()
    expect(report).not.toHaveBeenCalled()
  })
})
