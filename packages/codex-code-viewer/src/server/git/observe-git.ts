import {type FSWatcher, readFileSync, watch} from 'node:fs'
import {join} from 'node:path'
import {runGit} from './run-git'

const symbolicTarget = (directory: string, name: string): string | undefined => {
  try {
    return /^ref: (?<target>refs\/.+)$/u.exec(readFileSync(join(directory, name), 'utf8').trim())
      ?.groups?.target
  } catch {
    return undefined
  }
}

const changesComparison = (path: string, git: string, common: string): boolean => {
  if (['', 'HEAD', 'packed-refs', 'config', 'refs/remotes/origin/HEAD'].includes(path)) {
    return true
  }
  if ((path !== 'refs' && !path.startsWith('refs/')) || path.endsWith('.lock')) {
    return false
  }
  if (path === 'refs/replace' || path.startsWith('refs/replace/')) {
    return true
  }
  return [symbolicTarget(git, 'HEAD'), symbolicTarget(common, 'refs/remotes/origin/HEAD')].some(
    (ref) => ref === path || ref?.startsWith(`${path}/`) === true,
  )
}

/** Observes index/ref changes in both ordinary repositories and linked worktrees. */
export const observeGit = (root: string) => {
  const listeners = new Set<(baseline: boolean) => void>()
  const watchers: FSWatcher[] = []
  const lifetime = new AbortController()
  const notify = (baseline: boolean): void => listeners.forEach((listener) => listener(baseline))
  const started = Promise.all([
    runGit(root, ['rev-parse', '--path-format=absolute', '--git-dir'], lifetime.signal),
    runGit(root, ['rev-parse', '--path-format=absolute', '--git-common-dir'], lifetime.signal),
  ])
    .then(([gitResult, commonResult]) => {
      if (lifetime.signal.aborted || !gitResult.ok || !commonResult.ok) {
        return
      }
      const git = gitResult.output.replace(/\n$/u, '')
      const common = commonResult.output.replace(/\n$/u, '')
      for (const directory of new Set([git, common])) {
        try {
          const watcher = watch(
            directory,
            {persistent: false, recursive: true},
            (_event, filename) => {
              const path = filename?.toString().replaceAll('\\', '/') ?? ''
              if (path === 'index') {
                notify(false)
              } else if (changesComparison(path, git, common)) {
                notify(true)
              }
            },
          )
          watcher.on('error', () => notify(true))
          watchers.push(watcher)
        } catch {
          // File events and explicit refresh still work on platforms without recursive metadata watching.
          notify(true)
        }
      }
    })
    .catch((error: unknown) => {
      if (!lifetime.signal.aborted) {
        console.warn('Git metadata observation failed', error)
      }
    })
  return {
    dispose: (): void => {
      lifetime.abort()
      watchers.forEach((watcher) => watcher.close())
      listeners.clear()
    },
    ready: started,
    subscribe: (listener: (baseline: boolean) => void): (() => void) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
  }
}
