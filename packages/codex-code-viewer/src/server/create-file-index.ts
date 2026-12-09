import {type BigIntStats, type FSWatcher, lstatSync, statSync, watch} from 'node:fs'
import {basename, dirname, relative, resolve, sep} from 'node:path'
import type {ScanBatch, WorkspaceTree} from '../shared/contracts'
import {type DirectoryListing} from './read-directory'
import {createDirectoryCache} from './create-directory-cache'
import {canonicalPath, isWithin} from './file-access'
import {isBrowsablePath} from '../shared/is-browsable-path'
import {MAX_FILE_SEARCH_RESULTS} from '../shared/file-search-limits'
import {findFilePaths} from './find-file-paths'
import {fileRevision} from './file-revision'

export interface FileChange {
  readonly path: string | null
  readonly event: string
  readonly tree: boolean
}
export interface FileIndex {
  dispose(): void
  list(query: string, limit?: number): Promise<string[]>
  observe(directories: readonly string[]): void
  open(path: string): void
  scan(
    directories: readonly string[] | undefined,
    signal: AbortSignal,
    versions?: Readonly<Record<string, string>>,
  ): AsyncGenerator<ScanBatch>
  subscribeChanges(listener: (change: FileChange) => void): () => void
  tree(): Promise<WorkspaceTree>
}
const BATCH_SIZE = 256
const normalize = (root: string, path: string): string => relative(root, path).split(sep).join('/')

const isOriginalRoot = (path: string, original: BigIntStats): boolean => {
  try {
    const current = statSync(path, {bigint: true, throwIfNoEntry: false})
    return current?.dev === original.dev && current.ino === original.ino
  } catch {
    return false
  }
}

const watchChanges = (root: string, receive: (event: string, path: string | null) => void) => {
  const name = basename(root)
  const original = statSync(root, {bigint: true})
  const child = resolve(root, name)
  const readChild = () => {
    try {
      const entry = lstatSync(child, {bigint: true, throwIfNoEntry: false})
      return entry === undefined
        ? undefined
        : {dev: entry.dev, ino: entry.ino, revision: fileRevision(entry)}
    } catch {
      return undefined
    }
  }
  let previous = readChild()
  return (event: string, filename: string | Buffer | null): void => {
    const path = filename?.toString() ?? ''
    if (path === '' || (path === name && !isOriginalRoot(root, original))) {
      receive(event, null)
    } else if (path === name) {
      const next = readChild()
      if (next?.revision !== previous?.revision) {
        const entryChanged = next?.dev !== previous?.dev || next?.ino !== previous?.ino
        previous = next
        receive(entryChanged ? 'rename' : event, child)
      }
    } else {
      receive(event, resolve(root, path))
    }
  }
}

interface DirectoryEntryChange {
  readonly path: string
  readonly parent: string
  readonly marker: boolean
}

const updateDirectory = (
  cache: ReturnType<typeof createDirectoryCache>,
  change: DirectoryEntryChange,
): boolean => {
  const {marker, parent, path} = change
  const entriesChanged = marker || cache.changedEntry(parent, path)
  if (entriesChanged) {
    cache.invalidate(parent)
  }
  cache.invalidate(path)
  if (marker) {
    cache.resetPolicy(parent)
  }
  return entriesChanged
}

function* batches(root: string, listing: DirectoryListing): Generator<ScanBatch> {
  const directory = normalize(root, listing.directories[0].path)
  const directories = listing.directories.slice(1).map((entry) => normalize(root, entry.path))
  const count = Math.max(directories.length, listing.files.length, 1)
  for (let offset = 0; offset < count; offset += BATCH_SIZE) {
    yield {
      complete: listing.complete !== false && offset + BATCH_SIZE >= count,
      directories: directories.slice(offset, offset + BATCH_SIZE),
      directory,
      failed: listing.truncated,
      files: listing.files.slice(offset, offset + BATCH_SIZE).map((file) => ({...file})),
      ...(listing.version !== undefined && offset + BATCH_SIZE >= count
        ? {version: listing.version}
        : {}),
    }
  }
}

const collectFilePaths = async (
  source: AsyncIterable<ScanBatch>,
  query: string,
  limit: number,
): Promise<string[]> => {
  const result = await findFilePaths(source, query, limit)
  if (result.failed) {
    throw new Error('Some workspace directories could not be read')
  }
  return result.paths
}

/** Discovers paths asynchronously and reports which changes invalidate observed directory listings. */
export const createFileIndex = (root: string): FileIndex => {
  const canonical = canonicalPath(root)
  const cache = createDirectoryCache(canonical)
  const changes = new Set<Parameters<FileIndex['subscribeChanges']>[0]>()
  const lifetime = new AbortController()
  let observed = new Set<string>()
  let opened: string | null = null
  let watcher: FSWatcher | null = null
  const ignored = (path: string): boolean =>
    !isBrowsablePath(normalize(canonical, path)) || cache.excluded(path)
  const notify = (path: string | null, event: string, tree: boolean): void => {
    const relativePath = path === null ? null : normalize(canonical, path) || null
    const change = {event, path: relativePath, tree}
    changes.forEach((listener) => listener(change))
  }
  const changed = (event: string, path: string | null): void => {
    if (path === null) {
      cache.clear()
      notify(null, event, true)
      return
    }
    const marker = event === 'rename' && basename(path) === 'pyvenv.cfg'
    if (path !== opened && !marker && ignored(path)) {
      return
    }
    // A virtual environment becoming ordinary source changes its parent's visible entry.
    const parent = marker ? dirname(dirname(path)) : dirname(path)
    const entriesChanged = event === 'rename' && updateDirectory(cache, {marker, parent, path})
    notify(
      path,
      event,
      (entriesChanged && observed.has(parent)) || (event === 'rename' && observed.has(path)),
    )
  }
  try {
    const receive = watchChanges(canonical, changed)
    watcher = watch(canonical, {persistent: false, recursive: true}, (event, filename) => {
      if (!lifetime.signal.aborted) {
        receive(event, filename)
      }
    })
    watcher.on('error', () => {
      cache.clear()
      watcher?.close()
      watcher = null
      notify(null, 'change', true)
    })
  } catch {
    watcher = null
  }
  async function* scan(
    directories: readonly string[] | undefined,
    requestedSignal: AbortSignal,
    versions: Readonly<Record<string, string>> = {},
  ): AsyncGenerator<ScanBatch> {
    const signal = AbortSignal.any([lifetime.signal, requestedSignal])
    signal.throwIfAborted()
    const recursive = directories === undefined
    const pending = [...new Set(directories ?? [''])].sort(
      (left, right) => left.split('/').length - right.split('/').length,
    )
    async function* visit(path: string): AsyncGenerator<ScanBatch> {
      signal.throwIfAborted()
      const directory = resolve(canonical, path)
      if (!isWithin(canonical, directory) || (path !== '' && ignored(directory))) {
        return
      }
      try {
        for await (const listing of cache.scan(directory, signal)) {
          if (recursive) {
            pending.push(
              ...listing.directories.slice(1).map((entry) => normalize(canonical, entry.path)),
            )
          }
          if (recursive || listing.version === undefined || versions[path] !== listing.version) {
            // oxlint-disable-next-line eslint-js/yield-star-spacing -- Oxfmt formats generator delegation with this spacing.
            yield* batches(canonical, listing)
          }
        }
      } catch (error) {
        signal.throwIfAborted()
        if (recursive && path === '') {
          throw error
        }
        yield {complete: true, directories: [], directory: path, failed: true, files: []}
      }
    }
    for (let cursor = 0; cursor < pending.length; cursor += 1) {
      // oxlint-disable-next-line eslint-js/yield-star-spacing -- Oxfmt formats generator delegation with this spacing.
      yield* visit(pending[cursor])
    }
  }
  return {
    dispose: () => {
      lifetime.abort()
      changes.clear()
      watcher?.close()
      cache.clear()
    },
    list: (query, limit = MAX_FILE_SEARCH_RESULTS) =>
      collectFilePaths(scan(undefined, lifetime.signal), query, limit),
    observe: (directories) => {
      const next = new Set(
        directories
          .map((path) => resolve(canonical, path))
          .filter((path) => isWithin(canonical, path)),
      )
      for (const directory of next) {
        if (!observed.has(directory)) {
          cache.invalidate(directory)
        }
      }
      observed = next
    },
    open: (path) => {
      opened = resolve(canonical, path)
    },
    scan,
    subscribeChanges: (listener) => {
      if (!lifetime.signal.aborted) {
        changes.add(listener)
      }
      return () => changes.delete(listener)
    },
    tree: async () => {
      const listings = await Array.fromAsync(scan(undefined, lifetime.signal))
      return {
        directories: listings.flatMap((listing) => listing.directories),
        files: listings.flatMap((listing) => listing.files),
        truncated: listings.some((listing) => listing.failed),
      }
    },
  }
}
