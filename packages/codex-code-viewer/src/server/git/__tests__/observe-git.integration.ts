import * as fs from 'node:fs'
import {EventEmitter} from 'node:events'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {execFileSync} from 'node:child_process'
import {expect, it, vi} from 'vitest'
import {observeGit} from '../observe-git'
import {readBaseline} from '../read-baseline'
import {readChanges} from '../read-changes'

vi.mock('node:fs', async () => {
  const actual = await vi.importActual<typeof import('node:fs')>('node:fs')
  return {...actual, openSync: vi.fn(actual.openSync), watch: vi.fn(actual.watch)}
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

it('should invalidate Git status when worktree configuration changes which files are ignored', async () => {
  const root = fs.mkdtempSync(join(tmpdir(), 'viewer-git-worktree-config-'))
  const git = (...args: string[]): void => {
    execFileSync('git', ['-C', root, ...args])
  }
  let dispose = (): void => {}
  try {
    git('init', '-q')
    git('config', 'extensions.worktreeConfig', 'true')
    const excludes = join(root, '.git', 'viewer-excludes')
    git('config', 'core.excludesFile', excludes)
    fs.writeFileSync(join(root, 'item.txt'), 'local file')
    fs.writeFileSync(excludes, '')
    const worktreeExcludes = join(root, '.git', 'viewer-worktree-excludes')
    fs.writeFileSync(worktreeExcludes, 'item.txt\n')
    const changed = mockWatcher()
    const observer = observeGit(root)
    dispose = observer.dispose
    await observer.ready
    const listener = vi.fn()
    observer.subscribe(listener)
    expect((await readChanges(root)).files).toEqual([
      {kind: 'added', openable: true, path: 'item.txt'},
    ])

    git('config', '--worktree', 'core.excludesFile', worktreeExcludes)
    changed('config.worktree')
    expect((await readChanges(root)).files).toEqual([])
    expect(listener).toHaveBeenCalledExactlyOnceWith(true)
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

it('should reread only affected comparison refs', async () => {
  const root = fs.mkdtempSync(join(tmpdir(), 'viewer-git-targets-'))
  const git = (...args: string[]): void => {
    execFileSync('git', [
      '-C',
      root,
      '-c',
      'user.name=Viewer Test',
      '-c',
      'user.email=viewer@example.test',
      '-c',
      'commit.gpgsign=false',
      ...args,
    ])
  }
  let dispose = (): void => {}
  try {
    git('init', '-q', '--initial-branch=main')
    git('commit', '--allow-empty', '-qm', 'Initial branch')
    git('branch', 'topic')
    git('update-ref', 'refs/remotes/origin/main', 'HEAD')
    git('update-ref', 'refs/remotes/origin/stable', 'HEAD')
    git('symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/main')
    const changed = mockWatcher()
    const observer = observeGit(root)
    dispose = observer.dispose
    await observer.ready
    const listener = vi.fn()
    observer.subscribe(listener)
    const metadata = join(fs.realpathSync(root), '.git')
    const opened = vi.mocked(fs.openSync).mockClear()
    const openedPaths = () => opened.mock.calls.map(([path]) => path)

    changed('refs/heads/unrelated')
    changed('refs/remotes/origin/unrelated')
    expect(listener).not.toHaveBeenCalled()
    expect(opened).not.toHaveBeenCalled()
    changed('refs/heads/main')
    changed('refs/remotes/origin/main')
    expect(listener).toHaveBeenCalledTimes(2)
    expect(openedPaths()).toEqual([
      join(metadata, 'refs/heads/main'),
      join(metadata, 'refs/remotes/origin/main'),
    ])

    git('symbolic-ref', 'HEAD', 'refs/heads/topic')
    changed('HEAD')
    git('symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/stable')
    changed('refs/remotes/origin')
    expect(listener).toHaveBeenCalledTimes(4)
    opened.mockClear()

    changed('refs/heads/main')
    changed('refs/remotes/origin/main')
    expect(listener).toHaveBeenCalledTimes(4)
    expect(opened).not.toHaveBeenCalled()
    changed('refs/heads/topic')
    changed('refs/remotes/origin/stable')
    expect(listener).toHaveBeenCalledTimes(6)
    expect(openedPaths()).toEqual([
      join(metadata, 'refs/heads/topic'),
      join(metadata, 'refs/remotes/origin/stable'),
    ])
  } finally {
    dispose()
    fs.rmSync(root, {force: true, recursive: true})
  }
})

it('should invalidate the baseline when a branch behind chained symbolic refs advances', async () => {
  const root = fs.mkdtempSync(join(tmpdir(), 'viewer-git-symbolic-chain-'))
  const git = (...args: string[]): string =>
    execFileSync(
      'git',
      [
        '-C',
        root,
        '-c',
        'user.name=Viewer Test',
        '-c',
        'user.email=viewer@example.test',
        '-c',
        'commit.gpgsign=false',
        ...args,
      ],
      {encoding: 'utf8'},
    ).trim()
  let dispose = (): void => {}
  try {
    git('init', '-q')
    fs.writeFileSync(join(root, 'file.ts'), 'before')
    git('add', 'file.ts')
    git('commit', '-qm', 'First revision')
    const first = git('rev-parse', 'HEAD')
    fs.writeFileSync(join(root, 'file.ts'), 'after')
    git('commit', '-qam', 'Second revision')
    const second = git('rev-parse', 'HEAD')
    const alias = 'refs/remotes/origin/default'
    const branch = 'refs/remotes/origin/main'
    git('update-ref', branch, first)
    git('symbolic-ref', 'refs/remotes/origin/HEAD', alias)
    git('symbolic-ref', alias, branch)

    const changed = mockWatcher()
    const observer = observeGit(root)
    dispose = observer.dispose
    await observer.ready
    const listener = vi.fn()
    observer.subscribe(listener)
    expect((await readBaseline(root, 'file.ts')).source).toBe('before')

    git('update-ref', branch, second)
    changed(branch)
    expect((await readBaseline(root, 'file.ts')).source).toBe('after')
    expect(listener).toHaveBeenCalledExactlyOnceWith(true)

    const replacement = 'refs/remotes/origin/stable'
    git('update-ref', replacement, first)
    git('symbolic-ref', branch, replacement)
    changed(branch)
    expect((await readBaseline(root, 'file.ts')).source).toBe('before')
    listener.mockClear()
    git('update-ref', replacement, second)
    changed(replacement)
    expect((await readBaseline(root, 'file.ts')).source).toBe('after')
    expect(listener).toHaveBeenCalledExactlyOnceWith(true)
  } finally {
    dispose()
    fs.rmSync(root, {force: true, recursive: true})
  }
})

it.skipIf(process.platform === 'win32')(
  'should invalidate the baseline when the branch behind a legacy HEAD symlink advances',
  async () => {
    const root = fs.mkdtempSync(join(tmpdir(), 'viewer-git-head-link-'))
    const git = (...args: string[]): string =>
      execFileSync(
        'git',
        [
          '-C',
          root,
          '-c',
          'user.name=Viewer Test',
          '-c',
          'user.email=viewer@example.test',
          '-c',
          'commit.gpgsign=false',
          ...args,
        ],
        {encoding: 'utf8'},
      ).trim()
    let dispose = (): void => {}
    try {
      git('init', '-q', '--initial-branch=main')
      fs.writeFileSync(join(root, 'file.ts'), 'before')
      git('add', 'file.ts')
      git('commit', '-qm', 'First revision')
      git('branch', 'legacy')
      fs.writeFileSync(join(root, 'file.ts'), 'after')
      git('commit', '-qam', 'Second revision')
      const second = git('rev-parse', 'HEAD')
      const branch = 'refs/heads/legacy'
      const head = join(root, '.git', 'HEAD')
      fs.unlinkSync(head)
      fs.symlinkSync(branch, head)

      const changed = mockWatcher()
      const observer = observeGit(root)
      dispose = observer.dispose
      await observer.ready
      const listener = vi.fn()
      observer.subscribe(listener)
      expect((await readBaseline(root, 'file.ts')).source).toBe('before')

      git('update-ref', branch, second)
      changed(branch)
      expect((await readBaseline(root, 'file.ts')).source).toBe('after')
      expect(listener).toHaveBeenCalledExactlyOnceWith(true)
    } finally {
      dispose()
      fs.rmSync(root, {force: true, recursive: true})
    }
  },
)
