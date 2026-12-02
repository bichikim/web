import {type FSWatcher, readFileSync, watch, type WatchListener} from 'node:fs'
import {join} from 'node:path'
import {classifyGitChange, ORIGIN_HEAD_REF} from './classify-git-change'
import {runGit} from './run-git'

const readSymbolicTarget = (directory: string, name: string): string | undefined => {
  try {
    return /^ref: (?<target>refs\/.+)$/u.exec(readFileSync(join(directory, name), 'utf8').trim())
      ?.groups?.target
  } catch {
    return undefined
  }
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
      const readTargets = () => [
        readSymbolicTarget(git, 'HEAD'),
        readSymbolicTarget(common, ORIGIN_HEAD_REF),
      ]
      let targets: ReturnType<typeof readTargets> = []
      const refreshComparison = (): void => {
        targets = readTargets()
        notify(true)
      }
      const receive: WatchListener<string> = (_event, filename) => {
        const path = filename?.replaceAll('\\', '/') ?? ''
        const change = classifyGitChange(path, targets)
        switch (change) {
          case 'status':
            notify(false)
            return
          case 'comparison':
            notify(true)
            return
          case 'read-targets':
            refreshComparison()
            return
          case 'ignore':
            return
        }
        return change satisfies never
      }
      for (const directory of new Set([git, common])) {
        try {
          const watcher = watch(directory, {persistent: false, recursive: true}, receive)
          watcher.on('error', refreshComparison)
          watchers.push(watcher)
        } catch {
          // File events and explicit refresh still work on platforms without recursive metadata watching.
          notify(true)
        }
      }
      // Install both watchers before taking the initial snapshot so intervening changes are observed.
      targets = readTargets()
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
