import {type FSWatcher, watch, type WatchListener} from 'node:fs'
import {canonicalPath} from '../file-access'
import {classifyGitChange} from './classify-git-change'
import {readComparisonRefs} from './read-comparison-refs'
import {runGit} from './run-git'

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
      const git = canonicalPath(gitResult.output.replace(/\n$/u, ''))
      const common = canonicalPath(commonResult.output.replace(/\n$/u, ''))
      const directories = {common, git}
      let targets: ReadonlyMap<string, string | undefined> = new Map()
      const refreshComparison = (path: string): void => {
        targets = readComparisonRefs(directories, targets, path)
        notify(true)
      }
      const receive: WatchListener<string> = (_event, filename) => {
        const path = filename?.replaceAll('\\', '/') ?? ''
        const change = classifyGitChange(path, targets.keys())
        switch (change) {
          case 'status':
            notify(false)
            return
          case 'comparison':
            notify(true)
            return
          case 'read-targets':
            refreshComparison(path)
            return
          case 'ignore':
            return
        }
        return change satisfies never
      }
      for (const directory of new Set([git, common])) {
        try {
          const watcher = watch(directory, {persistent: false, recursive: true}, receive)
          watcher.on('error', () => refreshComparison(''))
          watchers.push(watcher)
        } catch {
          // File events and explicit refresh still work on platforms without recursive metadata watching.
          notify(true)
        }
      }
      // Install both watchers before taking the initial snapshot so intervening changes are observed.
      targets = readComparisonRefs(directories, targets, '')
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
