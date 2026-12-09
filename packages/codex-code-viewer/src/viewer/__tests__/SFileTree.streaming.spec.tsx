/** @vitest-environment jsdom */
import {createSignal} from 'solid-js'
import {cleanup, fireEvent, render, screen, waitFor} from '@solidjs/testing-library'
import {afterEach, describe, expect, it, vi} from 'vitest'
import type {ScanBatch, WorkspaceSession} from '../../shared/contracts'
import {SFileTree} from '../SFileTree'
import type {ViewerPort} from '../types'

interface ControlledStream {
  readonly send: (batch: ScanBatch) => void
  readonly finish: () => void
  readonly signal: AbortSignal
  readonly cancelled: ReturnType<typeof vi.fn>
}
const setup = () => {
  const waiting: ((stream: ControlledStream) => void)[] = []
  const available: ControlledStream[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn((_url: string, options: RequestInit) => {
      const cancelled = vi.fn()
      const response = new Response(
        new ReadableStream<Uint8Array>({
          cancel: cancelled,
          start: (controller) => {
            const send = (value: unknown) =>
              controller.enqueue(new TextEncoder().encode(`${JSON.stringify(value)}\n`))
            const stream = {
              cancelled,
              finish: () => {
                send({done: true})
                controller.close()
              },
              send,
              signal: options.signal!,
            }
            const receive = waiting.shift()
            if (receive === undefined) {
              available.push(stream)
            } else {
              receive(stream)
            }
          },
        }),
      )
      return Promise.resolve(response)
    }),
  )
  const port: ViewerPort = {
    call: vi.fn().mockResolvedValue({
      content: [],
      structuredContent: {url: 'http://127.0.0.1:4321/scan/test'},
    }),
    context: vi.fn(),
    start: vi.fn().mockResolvedValue(() => {}),
  }
  return {
    port,
    stream: (): Promise<ControlledStream> => {
      const stream = available.shift()
      return stream === undefined
        ? new Promise((resolve) => {
            waiting.push(resolve)
          })
        : Promise.resolve(stream)
    },
  }
}
const rootBatch: ScanBatch = {complete: true, directories: ['src'], directory: '', files: []}
const sourceBatch: ScanBatch = {
  complete: true,
  directories: [],
  directory: 'src',
  files: [{openable: true, path: 'src/main.ts'}],
}
const session: WorkspaceSession = {session: 'first', workspace: '/project'}

describe('SFileTree streaming', () => {
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })
  it('should expand a folder immediately and replace its skeleton with its files', async () => {
    const {port, stream} = setup()
    const initial = stream()
    render(() => <SFileTree port={port} session={session} visible />)
    const root = await initial
    root.send(rootBatch)
    root.finish()
    const folder = await screen.findByRole('treeitem', {name: 'src'})
    const expansion = stream()
    folder.focus()
    fireEvent.keyDown(folder, {key: 'ArrowRight'})
    expect(folder).toHaveAttribute('aria-expanded', 'true')
    expect(folder).toHaveAttribute('aria-busy', 'true')
    expect(screen.getByText('불러오는 중…')).toHaveClass('sr-only')
    fireEvent.keyDown(folder, {key: 'ArrowDown'})
    expect(folder).toHaveFocus()

    const expanded = await expansion
    expanded.send(sourceBatch)
    expanded.finish()
    await screen.findByRole('treeitem', {name: 'main.ts'})
    expect(screen.queryByRole('status')).toBeNull()
    expect(folder).not.toHaveAttribute('aria-busy')
    expect(folder).toHaveFocus()
  })

  it('should show an empty folder only after its listing is complete', async () => {
    const {port, stream} = setup()
    const initial = stream()
    render(() => <SFileTree port={port} session={session} visible />)
    const root = await initial
    root.send(rootBatch)
    root.finish()
    const folder = await screen.findByRole('treeitem', {name: 'src'})
    const expansion = stream()
    fireEvent.click(folder)
    expect(screen.getByRole('status')).toHaveTextContent('불러오는 중…')
    const expanded = await expansion
    expanded.send({...sourceBatch, files: []})
    expanded.finish()
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('빈 폴더'))
    fireEvent.click(folder)
    expect(screen.queryByRole('status')).toBeNull()
  })
  it('should retain unchanged branches when the server sends only the changed directory', async () => {
    const {port, stream} = setup()
    const [revision, setRevision] = createSignal(0)
    const initial = stream()
    render(() => <SFileTree port={port} session={session} visible revision={revision()} />)
    const root = await initial
    root.send({...rootBatch, version: 'root'})
    root.finish()
    const folder = await screen.findByRole('treeitem', {name: 'src'})
    const expansion = stream()
    fireEvent.click(folder)
    const expanded = await expansion
    expect(port.call).toHaveBeenLastCalledWith('code.tree', {
      directories: ['', 'src'],
      session: 'first',
      stream: true,
      versions: {'': 'root'},
    })
    expanded.send({...sourceBatch, version: 'source'})
    expanded.finish()
    await screen.findByRole('treeitem', {name: 'main.ts'})
    const update = stream()
    setRevision(1)
    const refreshed = await update
    expect(port.call).toHaveBeenLastCalledWith('code.tree', {
      directories: ['', 'src'],
      session: 'first',
      stream: true,
      versions: {'': 'root', src: 'source'},
    })
    refreshed.send({...sourceBatch, files: [{openable: true, path: 'src/new.ts'}], version: 'next'})
    refreshed.finish()
    await screen.findByRole('treeitem', {name: 'new.ts'})
    expect(screen.queryByRole('treeitem', {name: 'main.ts'})).toBeNull()
    expect(screen.getByRole('treeitem', {name: 'src'})).toBe(folder)
    const collapse = stream()
    fireEvent.click(folder)
    const collapsed = await collapse
    collapsed.finish()
    await waitFor(() => expect(screen.getByRole('tree')).toHaveAttribute('aria-busy', 'false'))
    expect(screen.getByRole('treeitem', {name: 'src'})).toBe(folder)
    expect(screen.queryByRole('treeitem', {name: 'new.ts'})).toBeNull()
  })
  it('should show the first batch before the frame and cancel the pending frame on disposal', async () => {
    const frames: FrameRequestCallback[] = []
    const cancel = vi.fn()
    vi.stubGlobal(
      'requestAnimationFrame',
      vi.fn((callback: FrameRequestCallback) => frames.push(callback)),
    )
    vi.stubGlobal('cancelAnimationFrame', cancel)
    const {port, stream} = setup()
    const initial = stream()
    const mounted = render(() => <SFileTree port={port} session={session} visible />)
    const root = await initial
    root.send(rootBatch)
    await screen.findByRole('treeitem', {name: 'src'})
    expect(frames).toHaveLength(1)
    expect(screen.getByRole('tree')).toHaveAttribute('aria-busy', 'true')
    mounted.unmount()
    expect(cancel).toHaveBeenCalledWith(1)
    expect(root.signal.aborted).toBe(true)
    await waitFor(() => expect(root.cancelled).toHaveBeenCalledOnce())
  })
  it('should clear cached search previews when the server completes without any matching batches', async () => {
    const {port, stream} = setup()
    const initial = stream()
    render(() => <SFileTree port={port} session={session} visible />)
    const root = await initial
    root.send({...rootBatch, directories: [], files: [{openable: true, path: 'main.ts'}]})
    root.finish()
    await screen.findByRole('treeitem', {name: 'main.ts'})
    const search = stream()
    fireEvent.input(screen.getByRole('textbox', {name: '파일 필터링'}), {target: {value: 'main'}})
    expect(screen.getByRole('treeitem', {name: 'main.ts'})).toBeVisible()
    const result = await search
    result.finish()
    await waitFor(() => expect(screen.getByRole('tree')).toHaveAttribute('aria-busy', 'false'))
    expect(screen.queryByRole('treeitem', {name: 'main.ts'})).toBeNull()
  })
  it('should show early results and request only expanded folders after clicks and updates', async () => {
    const {port, stream} = setup()
    const [revision, setRevision] = createSignal(0)
    const initial = stream()
    render(() => <SFileTree port={port} session={session} visible revision={revision()} />)
    const root = await initial
    root.send(rootBatch)
    const folder = await screen.findByRole('treeitem', {name: 'src'})
    expect(screen.getByRole('tree')).toHaveAttribute('aria-busy', 'true')
    expect(screen.queryByRole('treeitem', {name: 'main.ts'})).toBeNull()
    root.finish()
    const expansion = stream()
    fireEvent.click(folder)
    const expanded = await expansion
    expect(port.call).toHaveBeenLastCalledWith('code.tree', {
      directories: ['', 'src'],
      session: 'first',
      stream: true,
    })
    expanded.send(rootBatch)
    expanded.send(sourceBatch)
    expanded.finish()
    await screen.findByRole('treeitem', {name: 'main.ts'})
    const collapse = stream()
    fireEvent.click(folder)
    const collapsed = await collapse
    collapsed.send(rootBatch)
    collapsed.finish()
    const update = stream()
    setRevision(1)
    const refreshed = await update
    expect(port.call).toHaveBeenLastCalledWith('code.tree', {
      directories: [''],
      session: 'first',
      stream: true,
    })
    refreshed.send({...rootBatch, files: [{openable: true, path: 'added.ts'}]})
    refreshed.finish()
    await screen.findByRole('treeitem', {name: 'added.ts'})
    expect(screen.queryByRole('treeitem', {name: 'main.ts'})).toBeNull()
    expect(folder).toHaveAttribute('aria-expanded', 'false')
  })
  it('should abort an old workspace stream and preserve only the new workspace results', async () => {
    const {port, stream} = setup()
    const [current, setCurrent] = createSignal(session)
    const initial = stream()
    render(() => <SFileTree port={port} session={current()} visible />)
    const first = await initial
    first.send(rootBatch)
    await screen.findByRole('treeitem', {name: 'src'})
    const replacement = stream()
    setCurrent({session: 'second', workspace: '/other'})
    const second = await replacement
    expect(first.signal.aborted).toBe(true)
    second.send({...rootBatch, directories: [], files: [{openable: true, path: 'current.ts'}]})
    second.finish()
    await screen.findByRole('treeitem', {name: 'current.ts'})
    expect(screen.queryByRole('treeitem', {name: 'src'})).toBeNull()
    await waitFor(() => expect(first.cancelled).toHaveBeenCalledOnce())
  })

  it('should only send the latest folder scope after a pending tree request', async () => {
    const {port, stream} = setup()
    render(() => <SFileTree port={port} session={session} visible />)
    const root = await stream()
    const folders = {...rootBatch, directories: ['docs', 'notes', 'src']}
    root.send(folders)
    root.finish()
    const source = await screen.findByRole('treeitem', {name: 'src'})
    await waitFor(() => expect(screen.getByRole('tree')).toHaveAttribute('aria-busy', 'false'))

    const started = Promise.withResolvers<Awaited<ReturnType<ViewerPort['call']>>>()
    vi.mocked(port.call).mockClear().mockReturnValueOnce(started.promise)
    try {
      fireEvent.click(source)
      fireEvent.click(screen.getByRole('treeitem', {name: 'docs'}))
      fireEvent.click(screen.getByRole('treeitem', {name: 'notes'}))
      expect(port.call).toHaveBeenCalledExactlyOnceWith('code.tree', {
        directories: ['', 'src'],
        session: 'first',
        stream: true,
      })
    } finally {
      started.resolve({
        content: [],
        structuredContent: {url: 'http://127.0.0.1:4321/scan/replaced'},
      })
    }

    const current = await stream()
    expect(port.call).toHaveBeenCalledTimes(2)
    expect(port.call).toHaveBeenLastCalledWith('code.tree', {
      directories: ['', 'docs', 'notes', 'src'],
      session: 'first',
      stream: true,
    })
    current.send(folders)
    current.send({
      ...sourceBatch,
      directory: 'notes',
      files: [{openable: true, path: 'notes/new.ts'}],
    })
    current.finish()
    await screen.findByRole('treeitem', {name: 'new.ts'})
  })

  it('should discard the queued scope when a different session opens', async () => {
    const {port, stream} = setup()
    const [current, setCurrent] = createSignal(session)
    const [revision, setRevision] = createSignal(0)
    const started = Promise.withResolvers<Awaited<ReturnType<ViewerPort['call']>>>()
    vi.mocked(port.call).mockReturnValueOnce(started.promise)
    render(() => <SFileTree port={port} session={current()} revision={revision()} visible />)
    try {
      setRevision(1)
      expect(port.call).toHaveBeenCalledOnce()
      setCurrent({session: 'second', workspace: '/other'})
      expect(port.call).toHaveBeenLastCalledWith('code.tree', {
        directories: [''],
        session: 'second',
        stream: true,
      })
    } finally {
      started.resolve({content: [], structuredContent: {url: 'http://127.0.0.1:4321/scan/old'}})
    }
    const replacement = await stream()
    replacement.send({...rootBatch, files: [{openable: true, path: 'current.ts'}]})
    replacement.finish()
    await screen.findByRole('treeitem', {name: 'current.ts'})
    expect(port.call).toHaveBeenCalledTimes(2)
  })

  it('should restart observation after the previous stop request finishes', async () => {
    const {port, stream} = setup()
    const [visible, setVisible] = createSignal(true)
    render(() => <SFileTree port={port} session={session} visible={visible()} />)
    const initial = await stream()
    initial.send(rootBatch)
    initial.finish()
    await screen.findByRole('treeitem', {name: 'src'})
    await waitFor(() => expect(screen.getByRole('tree')).toHaveAttribute('aria-busy', 'false'))

    const stopped = Promise.withResolvers<Awaited<ReturnType<ViewerPort['call']>>>()
    vi.mocked(port.call).mockClear().mockReturnValueOnce(stopped.promise)
    try {
      setVisible(false)
      expect(port.call).toHaveBeenLastCalledWith('code.tree', {
        directories: [],
        session: 'first',
        stream: true,
      })
      setVisible(true)
      expect(port.call).toHaveBeenCalledOnce()
    } finally {
      stopped.resolve({content: []})
    }

    const resumed = await stream()
    resumed.send({...rootBatch, files: [{openable: true, path: 'restored.ts'}]})
    resumed.finish()
    await screen.findByRole('treeitem', {name: 'restored.ts'})
  })

  it('should remove deleted cached descendants after their visible parent refreshes', async () => {
    const {port, stream} = setup()
    const initial = stream()
    render(() => (
      <SFileTree
        port={port}
        session={{
          ...session,
          document: {
            lines: [],
            location: {column: 1, line: 1, path: 'src/main.ts'},
            revision: 'revision',
            source: '',
          },
        }}
        visible
      />
    ))
    const first = await initial
    first.send(rootBatch)
    first.send(sourceBatch)
    first.finish()
    await screen.findByRole('treeitem', {name: 'main.ts'})
    await waitFor(() => expect(screen.getByRole('tree')).toHaveAttribute('aria-busy', 'false'))
    const refresh = stream()
    fireEvent.click(screen.getByRole('button', {name: '파일 트리 새로고침'}))
    const second = await refresh
    second.send({...rootBatch, directories: []})
    second.finish()
    await waitFor(() => expect(screen.queryByRole('treeitem', {name: 'src'})).toBeNull())
    expect(screen.queryByRole('treeitem', {name: 'main.ts'})).toBeNull()
  })
  it('should not restore a deleted expanded folder when its scoped request fails', async () => {
    const {port, stream} = setup()
    const [revision, setRevision] = createSignal(0)
    const initial = stream()
    render(() => <SFileTree port={port} session={session} visible revision={revision()} />)
    const root = await initial
    root.send(rootBatch)
    root.finish()
    const folder = await screen.findByRole('treeitem', {name: 'src'})
    const expansion = stream()
    fireEvent.click(folder)
    const expanded = await expansion
    expanded.send(sourceBatch)
    expanded.finish()
    await screen.findByRole('treeitem', {name: 'main.ts'})
    const update = stream()
    setRevision(1)
    const refreshed = await update
    refreshed.send({...rootBatch, directories: []})
    refreshed.send({...sourceBatch, failed: true, files: []})
    refreshed.finish()
    await waitFor(() => expect(screen.getByRole('tree')).toHaveAttribute('aria-busy', 'false'))
    expect(screen.queryByRole('treeitem', {name: 'src'})).toBeNull()
    expect(screen.queryByRole('treeitem', {name: 'main.ts'})).toBeNull()
    expect(screen.getAllByRole('status').map((node) => node.textContent)).toContain(
      '일부 폴더를 읽지 못했습니다. 새로고침하여 다시 탐색해 주세요.',
    )
  })
})
