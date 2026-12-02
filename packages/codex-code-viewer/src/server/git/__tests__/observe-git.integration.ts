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
  return {...actual, watch: vi.fn(actual.watch)}
})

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
    const watcher = vi.mocked(fs.watch)
    watcher.mockReturnValueOnce(
      Object.assign(new EventEmitter(), {close: vi.fn(), ref: vi.fn(), unref: vi.fn()}),
    )
    const observer = observeGit(root)
    dispose = observer.dispose
    await observer.ready
    const listener = vi.fn()
    observer.subscribe(listener)
    const calls: readonly unknown[][] = watcher.mock.calls
    const notify = calls.at(-1)?.[2]
    if (typeof notify !== 'function') {
      throw new Error('Missing Git watcher')
    }

    expect((await readBaseline(root, 'file.ts')).source).toBe('original')
    git('replace', original, replacement)
    notify('rename', `refs/replace/${original}`)
    expect((await readBaseline(root, 'file.ts')).source).toBe('replacement')
    expect(listener).toHaveBeenCalledExactlyOnceWith(true)
  } finally {
    dispose()
    fs.rmSync(root, {force: true, recursive: true})
  }
})
