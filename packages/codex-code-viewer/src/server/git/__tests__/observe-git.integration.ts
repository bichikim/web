import * as fs from 'node:fs'
import {EventEmitter} from 'node:events'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {execFileSync} from 'node:child_process'
import {expect, it, vi} from 'vitest'
import {observeGit} from '../observe-git'
import {readBaseline} from '../read-baseline'

vi.mock('node:fs', async () => {
  const actual = await vi.importActual<typeof import('node:fs')>('node:fs')
  return {...actual, readFileSync: vi.fn(actual.readFileSync), watch: vi.fn(actual.watch)}
})

const mockWatcher = () => {
  const watcher = vi.mocked(fs.watch)
  watcher.mockReturnValueOnce(
    Object.assign(new EventEmitter(), {close: vi.fn(), ref: vi.fn(), unref: vi.fn()}),
  )
  return (path: string): void => {
    const calls: readonly unknown[][] = watcher.mock.calls
    const receive = calls.at(-1)?.[2]
    if (typeof receive !== 'function') {
      throw new Error('Missing Git watcher')
    }
    receive('rename', path)
  }
}

it('should observe index events stored outside a linked worktree', async () => {
  const root = fs.mkdtempSync(join(tmpdir(), 'viewer-git-watch-'))
  const git = (...args: string[]): void => {
    execFileSync('git', ['-C', root, ...args])
  }
  let dispose = (): void => {}
  try {
    git('init', '-q')
    git('config', 'user.name', 'Viewer Test')
    git('config', 'user.email', 'viewer@example.test')
    fs.writeFileSync(join(root, 'file.ts'), 'before')
    git('add', '.')
    git('commit', '-qm', 'baseline')
    const worktree = join(root, 'linked')
    git('worktree', 'add', '--detach', worktree, 'HEAD')
    fs.writeFileSync(join(worktree, 'file.ts'), 'after')
    const observer = observeGit(worktree)
    dispose = observer.dispose
    await observer.ready
    const event = Promise.withResolvers<void>()
    const listener = vi.fn(() => event.resolve())
    observer.subscribe(listener)
    execFileSync('git', ['-C', worktree, 'add', 'file.ts'])
    await event.promise
    expect(listener).toHaveBeenCalled()
  } finally {
    dispose()
    fs.rmSync(root, {force: true, recursive: true})
  }
})

it('should invalidate the comparison when a replacement ref changes its baseline', async () => {
  const root = fs.mkdtempSync(join(tmpdir(), 'viewer-git-replace-'))
  const git = (...args: string[]): string =>
    execFileSync('git', ['-C', root, '-c', 'commit.gpgsign=false', ...args], {
      encoding: 'utf8',
    }).trim()
  let dispose = (): void => {}
  try {
    git('init', '-q')
    git('config', 'user.name', 'Viewer Test')
    git('config', 'user.email', 'viewer@example.test')
    fs.writeFileSync(join(root, 'file.ts'), 'original')
    git('add', '.')
    git('commit', '-qm', 'baseline')
    const original = git('rev-parse', 'HEAD')
    fs.writeFileSync(join(root, 'file.ts'), 'replacement')
    git('add', 'file.ts')
    const replacement = git('commit-tree', git('write-tree'), '-m', 'replacement')
    const changed = mockWatcher()
    const observer = observeGit(root)
    dispose = observer.dispose
    await observer.ready
    const listener = vi.fn()
    observer.subscribe(listener)
    expect((await readBaseline(root, 'file.ts')).source).toBe('original')
    git('replace', original, replacement)
    changed(`refs/replace/${original}`)
    expect((await readBaseline(root, 'file.ts')).source).toBe('replacement')
    expect(listener).toHaveBeenCalledExactlyOnceWith(true)
  } finally {
    dispose()
    fs.rmSync(root, {force: true, recursive: true})
  }
})

it('should read comparison targets again only when their metadata may have changed', async () => {
  const root = fs.mkdtempSync(join(tmpdir(), 'viewer-git-targets-'))
  const git = (...args: string[]): void => {
    execFileSync('git', ['-C', root, ...args])
  }
  let dispose = (): void => {}
  try {
    git('init', '-q', '--initial-branch=main')
    git('symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/main')
    const changed = mockWatcher()
    const observer = observeGit(root)
    dispose = observer.dispose
    await observer.ready
    const listener = vi.fn()
    observer.subscribe(listener)
    const reads = vi.mocked(fs.readFileSync).mockClear()

    changed('refs/heads/unrelated')
    changed('refs/remotes/origin/unrelated')
    expect(listener).not.toHaveBeenCalled()
    changed('refs/heads/main')
    changed('refs/remotes/origin/main')
    expect(listener).toHaveBeenCalledTimes(2)
    expect(reads).not.toHaveBeenCalled()

    git('symbolic-ref', 'HEAD', 'refs/heads/topic')
    changed('HEAD')
    git('symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/stable')
    changed('refs/remotes/origin')
    expect(listener).toHaveBeenCalledTimes(4)
    expect(reads).toHaveBeenCalled()
    reads.mockClear()

    changed('refs/heads/main')
    changed('refs/remotes/origin/main')
    expect(listener).toHaveBeenCalledTimes(4)
    changed('refs/heads/topic')
    changed('refs/remotes/origin/stable')
    expect(listener).toHaveBeenCalledTimes(6)
    expect(reads).not.toHaveBeenCalled()
  } finally {
    dispose()
    fs.rmSync(root, {force: true, recursive: true})
  }
})
