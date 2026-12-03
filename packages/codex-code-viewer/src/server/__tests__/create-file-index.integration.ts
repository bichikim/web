import * as fs from 'node:fs'
import * as asynchronous from 'node:fs/promises'
import {EventEmitter} from 'node:events'
import {tmpdir} from 'node:os'
import {basename, join} from 'node:path'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'
import {createFileIndex} from '../create-file-index'

vi.mock('node:fs', async () => {
  const actual = await vi.importActual<typeof import('node:fs')>('node:fs')
  return {...actual, watch: vi.fn(actual.watch)}
})
vi.mock('node:fs/promises', async () => {
  const actual = await vi.importActual<typeof import('node:fs/promises')>('node:fs/promises')
  return {...actual, readdir: vi.fn(actual.readdir)}
})

describe('createFileIndex', () => {
  let root: string
  let index: ReturnType<typeof createFileIndex>
  const scan = async (directories: string[]) =>
    Array.fromAsync(index.scan(directories, new AbortController().signal))
  const notifyChange = (event: string, path: string | null) => {
    const calls: readonly unknown[][] = vi.mocked(fs.watch).mock.calls
    const listener = calls.at(-1)?.[2]
    if (typeof listener !== 'function') {
      throw new Error('Missing watcher listener')
    }
    listener(event, path)
  }
  beforeEach(() => {
    vi.mocked(fs.watch).mockReturnValue(
      Object.assign(new EventEmitter(), {close: vi.fn(), ref: vi.fn(), unref: vi.fn()}),
    )
    root = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), 'viewer-index-')))
    fs.mkdirSync(join(root, 'src'))
    fs.writeFileSync(join(root, 'src/main.ts'), 'export const value = 1')
    index = createFileIndex(root)
  })
  afterEach(() => {
    index.dispose()
    vi.restoreAllMocks()
    vi.clearAllMocks()
    fs.rmSync(root, {force: true, recursive: true})
  })
  it('should distinguish tree changes from other visible paths without scanning', async () => {
    const change = vi.fn()
    index.observe([''])
    index.open('src/main.ts')
    const stop = index.subscribeChanges(change)
    await scan([''])
    const reads = vi.mocked(asynchronous.readdir).mock.calls.length
    notifyChange('change', 'src/main.ts')
    fs.writeFileSync(join(root, 'new.ts'), '')
    notifyChange('rename', 'new.ts')
    notifyChange('rename', 'src/unopened.ts')
    notifyChange('change', 'unopened.ts')
    notifyChange('change', 'node_modules/ignored.ts')
    expect(change.mock.calls.flat()).toEqual([
      {event: 'change', path: 'src/main.ts', tree: false},
      {event: 'rename', path: 'new.ts', tree: true},
      {event: 'rename', path: 'src/unopened.ts', tree: false},
      {event: 'change', path: 'unopened.ts', tree: false},
    ])
    expect(asynchronous.readdir).toHaveBeenCalledTimes(reads)
    stop()
    notifyChange('change', 'src/main.ts')
    expect(change).toHaveBeenCalledTimes(4)
  })
  it('should preserve tree listings when a rename event replaces a file without changing the entry', async () => {
    index.observe(['src'])
    await scan(['src'])
    const change = vi.fn()
    index.subscribeChanges(change)
    fs.writeFileSync(join(root, 'replacement'), 'updated source')
    fs.renameSync(join(root, 'replacement'), join(root, 'src/main.ts'))
    notifyChange('rename', 'src/main.ts')
    expect(change).toHaveBeenCalledExactlyOnceWith({
      event: 'rename',
      path: 'src/main.ts',
      tree: false,
    })
  })
  it('should scope additions and removals of a child named after the workspace', async () => {
    const name = basename(root)
    const path = join(root, name)
    index.observe([''])
    await scan([''])
    const change = vi.fn()
    index.subscribeChanges(change)

    fs.mkdirSync(path)
    notifyChange('change', name)
    notifyChange('rename', name)
    expect((await scan(['']))[0].directories).toContain(name)
    notifyChange('change', name)
    fs.rmdirSync(path)
    notifyChange('rename', name)
    expect((await scan(['']))[0].directories).not.toContain(name)
    notifyChange('change', name)
    expect(change.mock.calls.flat()).toEqual([
      {event: 'rename', path: name, tree: true},
      {event: 'rename', path: name, tree: true},
    ])
  })
  it('should report a root-wide change when the watched root itself is moved', () => {
    const moved = `${root}-moved`
    const change = vi.fn()
    index.subscribeChanges(change)
    fs.renameSync(root, moved)
    try {
      notifyChange('change', basename(root))
      expect(change).toHaveBeenCalledExactlyOnceWith({event: 'change', path: null, tree: true})
    } finally {
      fs.renameSync(moved, root)
    }
  })
  it('should rescan a same-name child folder replaced by another directory', async () => {
    const name = basename(root)
    const path = join(root, name)
    fs.mkdirSync(path)
    notifyChange('rename', name)
    index.observe(['', name])
    await scan(['', name])
    const change = vi.fn()
    index.subscribeChanges(change)
    fs.renameSync(path, join(root, 'moved'))
    fs.renameSync(join(root, 'src'), path)
    notifyChange('change', name)
    notifyChange('rename', name)
    expect(change).toHaveBeenCalledExactlyOnceWith({event: 'rename', path: name, tree: true})
    expect((await scan([name]))[0].files).toContainEqual({
      openable: true,
      path: `${name}/main.ts`,
    })
  })
  it('should keep watching the opened file inside an excluded directory', () => {
    const changed = vi.fn()
    index.subscribeChanges(changed)
    index.open('node_modules/selected.ts')
    notifyChange('change', 'node_modules/selected.ts')
    notifyChange('change', 'node_modules/ignored.ts')
    expect(changed).toHaveBeenCalledExactlyOnceWith({
      event: 'change',
      path: 'node_modules/selected.ts',
      tree: false,
    })
    expect(asynchronous.readdir).not.toHaveBeenCalled()
  })
  it('should read only requested directories and reuse unchanged expanded listings', async () => {
    const first = await scan([''])
    expect(first.flatMap((batch) => batch.directories)).toEqual(['src'])
    expect(first.flatMap((batch) => batch.files)).toEqual([])
    expect(asynchronous.readdir).toHaveBeenCalledTimes(1)
    await scan(['', 'src'])
    expect(asynchronous.readdir).toHaveBeenCalledTimes(2)
    await scan(['', 'src'])
    expect(asynchronous.readdir).toHaveBeenCalledTimes(2)
  })
  it('should stop recursive discovery after cancellation without reading closed descendants', async () => {
    const controller = new AbortController()
    const iterator = index.scan(undefined, controller.signal)
    const first = await iterator.next()
    expect(first.value?.directories).toEqual(['src'])
    controller.abort()
    await expect(iterator.next()).rejects.toThrow()
    expect(asynchronous.readdir).toHaveBeenCalledTimes(1)
  })
  it('should return only changed directory contents when the caller already has completed versions', async () => {
    index.observe(['', 'src'])
    const first = await scan(['', 'src'])
    const versions = Object.fromEntries(
      first
        .filter((batch) => batch.version !== undefined)
        .map((batch) => [batch.directory, batch.version!]),
    )
    expect(Object.keys(versions)).toEqual(['', 'src'])
    const signal = new AbortController().signal
    expect(await Array.fromAsync(index.scan(['', 'src'], signal, versions))).toEqual([])
    fs.writeFileSync(join(root, 'src/new.ts'), '')
    notifyChange('rename', 'src/new.ts')
    const changed = await Array.fromAsync(index.scan(['', 'src'], signal, versions))
    expect(changed.map((batch) => batch.directory)).toEqual(['src'])
    expect(changed[0].files).toContainEqual({openable: true, path: 'src/new.ts'})
    expect(changed[0].version).not.toBe(versions.src)
  })
  it('should reuse recursive search listings and discover additions in previously closed folders', async () => {
    const signal = new AbortController().signal
    await Array.fromAsync(index.scan(undefined, signal))
    const reads = vi.mocked(asynchronous.readdir).mock.calls.length
    await Array.fromAsync(index.scan(undefined, signal))
    expect(asynchronous.readdir).toHaveBeenCalledTimes(reads)
    fs.writeFileSync(join(root, 'src/added.ts'), '')
    notifyChange('rename', 'src/added.ts')
    const next = await Array.fromAsync(index.scan(undefined, signal))
    expect(next.flatMap((batch) => batch.files)).toContainEqual({
      openable: true,
      path: 'src/added.ts',
    })
    expect(asynchronous.readdir).toHaveBeenCalledTimes(reads + 1)
  })
  it('should replace all completed versions when a watcher cannot identify the changed path', async () => {
    const first = await scan(['', 'src'])
    const versions = Object.fromEntries(first.map((batch) => [batch.directory, batch.version!]))
    notifyChange('rename', null)
    const next = await Array.fromAsync(
      index.scan(['', 'src'], new AbortController().signal, versions),
    )
    expect(next.map((batch) => batch.directory)).toEqual(['', 'src'])
    expect(next.every((batch) => batch.version !== versions[batch.directory])).toBe(true)
  })
  it('should keep a completed directory cache when an unrelated folder changes during its scan', async () => {
    for (let entry = 0; entry < 300; entry += 1) {
      fs.writeFileSync(join(root, 'src', `file-${entry}.ts`), '')
    }
    const signal = new AbortController().signal
    const iterator = index.scan(['src'], signal)
    const first = await iterator.next()
    expect(first.value?.complete).toBe(false)
    fs.writeFileSync(join(root, 'new.ts'), '')
    notifyChange('rename', 'new.ts')
    const remaining = await Array.fromAsync(iterator)
    const version = remaining.at(-1)?.version
    expect(version).toBeTypeOf('string')
    const reads = vi.mocked(asynchronous.readdir).mock.calls.length
    expect(await Array.fromAsync(index.scan(['src'], signal, {src: version!}))).toEqual([])
    expect(asynchronous.readdir).toHaveBeenCalledTimes(reads)
  })
  it('should refresh reopened folders and search the latest closed subtree on demand', async () => {
    index.observe(['', 'src'])
    await scan(['', 'src'])
    index.observe([''])
    fs.writeFileSync(join(root, 'src/created.txt'), 'created')
    notifyChange('rename', 'src/created.txt')
    expect(await index.list('created')).toEqual(['src/created.txt'])
    index.observe(['', 'src'])
    expect((await scan(['', 'src'])).flatMap((batch) => batch.files)).toContainEqual({
      openable: true,
      path: 'src/created.txt',
    })
    fs.renameSync(join(root, 'src/created.txt'), join(root, 'src/renamed.txt'))
    expect(await index.list('created')).toEqual([])
    expect(await index.list('renamed')).toEqual(['src/renamed.txt'])
  })
  it('should validate requested metadata when watching is unavailable', async () => {
    vi.mocked(fs.watch).mockImplementationOnce(() => {
      throw new Error('watch unavailable')
    })
    const fallback = createFileIndex(root)
    try {
      const first = await Array.fromAsync(fallback.scan([''], new AbortController().signal))
      fs.writeFileSync(join(root, 'created.txt'), 'created')
      const result = await Array.fromAsync(
        fallback.scan([''], new AbortController().signal, {'': first[0].version!}),
      )
      expect(result.flatMap((batch) => batch.files)).toContainEqual({
        openable: true,
        path: 'created.txt',
      })
    } finally {
      fallback.dispose()
    }
  })
  it('should not let callers mutate cached scan entries', async () => {
    const tree = await scan(['src'])
    tree[0].files[0].path = 'changed'
    tree[0].files.splice(0)
    expect((await scan(['src']))[0].files).toContainEqual({openable: true, path: 'src/main.ts'})
  })
  it('should suppress dependency events and rediscover removed environment markers', async () => {
    fs.writeFileSync(join(root, 'Cargo.toml'), '')
    for (const path of ['target/deps', 'environment/lib']) {
      fs.mkdirSync(join(root, path), {recursive: true})
      fs.writeFileSync(join(root, path, 'dependency.txt'), '')
    }
    fs.writeFileSync(join(root, 'environment/pyvenv.cfg'), '')
    index.observe([''])
    await scan([''])
    const notify = vi.fn()
    index.subscribeChanges(notify)
    notifyChange('rename', 'target/deps/dependency.txt')
    notifyChange('rename', 'environment/lib/dependency.txt')
    expect(notify).not.toHaveBeenCalled()
    fs.rmSync(join(root, 'environment/pyvenv.cfg'))
    notifyChange('rename', 'environment/pyvenv.cfg')
    expect(notify).toHaveBeenCalledExactlyOnceWith({
      event: 'rename',
      path: 'environment/pyvenv.cfg',
      tree: true,
    })
    expect((await scan(['']))[0].directories).toContain('environment')
  })
  it('should deliver actual opened-file changes while gitignore remains unapplied', async () => {
    fs.writeFileSync(join(root, '.gitignore'), 'src/\n')
    index.dispose()
    const actual = await vi.importActual<typeof import('node:fs')>('node:fs')
    vi.mocked(fs.watch).mockImplementationOnce(actual.watch)
    index = createFileIndex(root)
    expect(await index.list('main')).toEqual(['src/main.ts'])
    index.open('src/main.ts')
    let stop = () => {}
    const changed = new Promise<void>((resolve) => {
      stop = index.subscribeChanges(({path}) => {
        if (path === 'src/main.ts' || path === null) {
          resolve()
        }
      })
    })
    try {
      fs.writeFileSync(join(root, 'src/main.ts'), 'export const value = 2')
      await changed
    } finally {
      stop()
    }
  })
  it('should report failed directories and reject new scans after disposal', async () => {
    expect((await scan(['missing']))[0]).toMatchObject({
      complete: true,
      directory: 'missing',
      failed: true,
    })
    index.dispose()
    await expect(scan([''])).rejects.toThrow()
  })
})
