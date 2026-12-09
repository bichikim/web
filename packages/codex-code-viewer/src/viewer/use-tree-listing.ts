import {type Accessor, batch, createEffect, createMemo, createSignal, on, onCleanup} from 'solid-js'
import type {ScanBatch} from '../shared/contracts'
import type {ViewerPort} from './types'
import {readWorkspaceStream} from './read-workspace-stream'
import {createTreeModel, type TreeModel} from './file-tree/create-tree-model'
import type {FileTreeNode} from './file-tree/types'
import {useLatestRequest} from './use-latest-request'
import {createTreeStreamConsumer} from './create-tree-stream-consumer'
import {filterFileTree} from './file-tree/filter-file-tree'
import {createScanRequests} from './create-scan-requests'

interface UseTreeListingProps {
  readonly directories: Accessor<string[] | undefined>
  readonly onError: (error: unknown) => void
  readonly port: ViewerPort
  readonly query: Accessor<string>
  readonly revision: Accessor<number>
  readonly session: Accessor<string | undefined>
  readonly visible: Accessor<boolean>
}
interface UseTreeListingResult {
  readonly incomplete: Accessor<boolean>
  readonly loaded: (path: string) => boolean
  readonly node: (path: string) => FileTreeNode | undefined
  readonly pending: Accessor<boolean>
  readonly reload: () => Promise<void>
  readonly tree: Accessor<readonly FileTreeNode[]>
}
interface ScanScope {
  readonly directories: string[] | undefined
  readonly requested: string[] | undefined
  readonly revision: number
}

const sameDirectories = (previous: string[] | undefined, next: string[] | undefined): boolean =>
  previous === next ||
  (previous !== undefined &&
    next !== undefined &&
    previous.length === next.length &&
    previous.every((path, index) => path === next[index]))

const browseDirectories = (
  directories: string[] | undefined,
  browse: Pick<TreeModel, 'loaded' | 'node'>,
  tree: Accessor<readonly FileTreeNode[]>,
): string[] | undefined => {
  if (directories === undefined || directories.length <= 1) {
    return directories
  }
  tree()
  const excluded = new Set<string>()
  // The scope orders parents before children. A completed parent listing is authoritative.
  return directories.filter((path) => {
    if (path === '') {
      return true
    }
    const parent = path.slice(0, Math.max(0, path.lastIndexOf('/')))
    if (
      !excluded.has(parent) &&
      (!browse.loaded(parent) || browse.node(path)?.kind === 'directory')
    ) {
      return true
    }
    excluded.add(path)
    return false
  })
}

const useScanScope = (
  requestedDirectories: Accessor<string[] | undefined>,
  browse: TreeModel,
  tree: Accessor<readonly FileTreeNode[]>,
) =>
  createMemo<ScanScope>((previous) => {
    const requested = requestedDirectories()
    const directories = browseDirectories(requested, browse, tree)
    const revision = previous?.revision ?? 0
    if (previous === undefined || sameDirectories(previous.directories, directories)) {
      return {directories, requested, revision}
    }
    const previousPaths = new Set(previous.directories)
    // Finish the active scan when a parent rules out a child. Newly found children need a scan.
    const changed =
      requested !== previous.requested || directories?.some((path) => !previousPaths.has(path))
    return {directories, requested, revision: changed ? revision + 1 : revision}
  })

const createTreeObservation = (props: Pick<UseTreeListingProps, 'port' | 'onError'>) => {
  let observing = false
  const requests = createScanRequests('code.tree', props.port, (mode) => {
    observing = mode === 'scan'
  })
  return {
    discard: requests.discard,
    forScan: requests.forScan,
    stop: async (session: string): Promise<void> => {
      requests.discard()
      if (observing) {
        await requests.stop({directories: [], session, stream: true}).catch(props.onError)
      }
    },
  }
}

/** Streams changed directory branches, cancelling replaced or hidden requests. */
export const useTreeListing = (props: UseTreeListingProps): UseTreeListingResult => {
  const browse = createTreeModel()
  const search = createTreeModel()
  const [tree, setTree] = createSignal<readonly FileTreeNode[]>([], {equals: false})
  const [incomplete, setIncomplete] = createSignal(false)
  const scope = useScanScope(props.directories, browse, tree)
  const scopeRevision = createMemo(() => scope().revision)
  const request = useLatestRequest((error) => {
    setIncomplete(true)
    props.onError(error)
  })
  let current = browse
  let controller: AbortController | null = null
  let observation = createTreeObservation(props)
  const load = async (force: boolean): Promise<void> => {
    controller?.abort()
    request.cancel()
    const session = props.session()
    if (session === undefined) {
      return
    }
    if (!props.visible()) {
      await observation.stop(session)
      return
    }
    const active = new AbortController()
    controller = active
    const {directories} = scope()
    const query = props.query().trim().toLowerCase()
    const model = directories === undefined ? search : browse
    if (directories === undefined) {
      search.clear()
    }
    model.begin()
    current = model
    setTree(directories === undefined ? filterFileTree(browse.roots(), query) : model.roots())
    const versions = force || directories === undefined ? {} : model.versions(directories)
    let first = true
    setIncomplete(false)
    const apply = (entry: ScanBatch): void => {
      if (active.signal.aborted || session !== props.session()) {
        return
      }
      if (entry.failed) {
        setIncomplete(true)
      }
      if (first && directories === undefined) {
        search.clear()
        setTree(search.roots())
      }
      first = false
      if (entry.snapshot && directories === undefined) {
        browse.receive(entry)
        model.receive({
          ...entry,
          directories: entry.directories.filter((path) => path.toLowerCase().includes(query)),
          files: entry.files.filter((file) => file.path.toLowerCase().includes(query)),
        })
        setTree(model.roots())
        return
      }
      if (
        directories !== undefined ||
        entry.snapshot ||
        entry.files.length > 0 ||
        entry.directories.length > 0
      ) {
        model.receive(entry)
        setTree(model.roots())
      }
    }
    const consumer = createTreeStreamConsumer({
      receive: (entries) => {
        batch(() => {
          for (const entry of entries) {
            apply(entry)
          }
        })
      },
      signal: active.signal,
    })
    await request.run(async () => {
      try {
        await readWorkspaceStream({
          input: {
            session,
            ...(directories === undefined ? {query} : {directories}),
            ...(Object.keys(versions).length === 0 ? {} : {versions}),
          },
          name: 'code.tree',
          port: observation.forScan(active.signal),
          receive: consumer.receive,
          signal: active.signal,
        })
      } finally {
        consumer.flush()
        if (
          first &&
          directories === undefined &&
          !active.signal.aborted &&
          session === props.session()
        ) {
          search.clear()
          setTree(search.roots())
        }
      }
    })
  }
  createEffect(
    on(
      [props.visible, props.session, scopeRevision, props.query, props.revision],
      ([, session], previous) => {
        if (previous === undefined || previous[1] !== session) {
          observation.discard()
          observation = createTreeObservation(props)
          browse.clear()
          search.clear()
          setTree([])
          setIncomplete(false)
        }
        load(false)
      },
    ),
  )
  onCleanup(() => {
    controller?.abort()
    observation.discard()
  })
  return {
    incomplete,
    loaded: (path: string): boolean => {
      tree()
      return browse.loaded(path)
    },
    node: (path: string): FileTreeNode | undefined => {
      tree()
      return current.node(path) ?? browse.node(path)
    },
    pending: request.pending,
    reload: (): Promise<void> => load(true),
    tree,
  }
}
