import {type Accessor, createEffect, createMemo, createSignal, on, onCleanup} from 'solid-js'
import type {CodeSource, ViewerConnection} from '../shared/contracts'
import {type ChangedFile, type WorkspaceChanges} from '../shared/change-contracts'
import {useLatestRequest} from './use-latest-request'
import type {ViewerPort} from './types'

interface UseWorkspaceChangesProps {
  readonly port: ViewerPort
  readonly session: Accessor<ViewerConnection | null>
  readonly revision: Accessor<number>
  readonly sources: Accessor<readonly CodeSource[]>
  readonly visible?: Accessor<boolean>
  readonly onError: (error: unknown) => void
}
const EMPTY: WorkspaceChanges = {available: false, base: null, files: []}

const sameWorkspaceChanges = (previous: WorkspaceChanges, next: WorkspaceChanges): boolean =>
  previous.available === next.available &&
  previous.base === next.base &&
  previous.files.length === next.files.length &&
  previous.files.every((file, index) => {
    const other = next.files[index]
    return file.path === other.path && file.kind === other.kind && file.openable === other.openable
  })

interface StatusRead {
  readonly session: string
  changed: boolean
}

export const useWorkspaceChanges = (props: UseWorkspaceChangesProps) => {
  const [snapshot, setSnapshot] = createSignal(EMPTY, {equals: sameWorkspaceChanges})
  const session = createMemo(() => props.session()?.session)
  const workspace = createMemo(() => props.session()?.workspace)
  const visible = props.visible ?? (() => true)
  const listing = useLatestRequest((error) => {
    if (visible()) {
      props.onError(error)
    }
  })
  let active: StatusRead | null = null
  const cancel = (): void => {
    active = null
    listing.cancel()
  }
  onCleanup(cancel)
  const refresh = async (
    job: StatusRead,
    read: NonNullable<ViewerPort['readChanges']>,
  ): Promise<void> => {
    do {
      job.changed = false
      // oxlint-disable-next-line no-await-in-loop -- Fold updates into one read after the previous read completes.
      const result = await listing.run(() => read(job.session))
      if (active !== job) {
        return
      }
      if (result !== null && visible()) {
        setSnapshot(result)
      }
    } while (job.changed && visible())
    active = null
  }
  createEffect(
    on(workspace, () => {
      setSnapshot(EMPTY)
    }),
  )
  const requestRefresh = (): void => {
    const current = session()
    const read = props.port.readChanges
    if (current === undefined || read === undefined) {
      cancel()
      setSnapshot(EMPTY)
      return
    }
    if (!visible()) {
      if (active !== null && active.session !== current) {
        cancel()
      }
      return
    }
    if (active?.session === current) {
      active.changed = true
    } else {
      const job = {changed: false, session: current}
      active = job
      refresh(job, read).catch(props.onError)
    }
  }
  createEffect(on([session, props.revision, visible], requestRefresh))
  const files = createMemo<readonly ChangedFile[]>(() => {
    if (!snapshot().available) {
      return []
    }
    const result = new Map(snapshot().files.map((file) => [file.path, file]))
    for (const source of props.sources()) {
      if (!result.has(source.path)) {
        result.set(source.path, {kind: 'modified', openable: true, path: source.path})
      }
    }
    return [...result.values()]
  })
  return {
    available: () => snapshot().available,
    base: () => snapshot().base,
    files,
    pending: listing.pending,
    refresh: requestRefresh,
  }
}
