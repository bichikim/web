import {type Accessor, batch, createEffect, createMemo, createSignal, on, onCleanup} from 'solid-js'
import type {ViewerConnection} from '../shared/contracts'
import {allWorkspaceChanges, type WorkspaceChange} from '../shared/workspace-update'
import type {ViewerPort} from './types'

interface UseWorkspaceUpdatesProps {
  readonly port: ViewerPort
  readonly session: Accessor<ViewerConnection | null>
  readonly blocked: Accessor<boolean>
  readonly refresh: (mode?: 'check') => Promise<void>
  readonly report: (error: unknown) => void
}

const MAX_PENDING_PATHS = 64

const mergePaths = (previous: readonly string[] | null, paths: readonly string[] | null) => {
  if (previous === null || paths === null) {
    return null
  }
  const combined = [...new Set([...previous, ...paths])]
  return combined.length > MAX_PENDING_PATHS ? null : combined
}

export const useWorkspaceUpdates = (props: UseWorkspaceUpdatesProps) => {
  const [workspaceRevision, setWorkspaceRevision] = createSignal(0)
  const [baselineRevision, setBaselineRevision] = createSignal(0)
  const [changesRevision, setChangesRevision] = createSignal(0)
  const [treeRevision, setTreeRevision] = createSignal(0)
  const [pending, setPending] = createSignal<readonly string[] | null>([])
  const session = createMemo(() => props.session()?.session)
  const applyChange = ({baseline, paths, status, tree}: WorkspaceChange): void => {
    if (!baseline && !status && !tree && paths?.length === 0) {
      return
    }
    batch(() => {
      setWorkspaceRevision((value) => value + 1)
      setBaselineRevision((value) => value + Number(baseline))
      setChangesRevision((value) => value + Number(status))
      setTreeRevision((value) => value + Number(tree))
      if (paths?.length !== 0) {
        setPending((previous) => mergePaths(previous, paths))
      }
    })
  }
  createEffect(
    on(session, (current) => {
      let disposed = false
      let stop: (() => Promise<void>) | undefined
      setPending([])
      if (current !== undefined) {
        props.port
          .watch?.(
            current,
            (change = allWorkspaceChanges) => {
              if (!disposed) {
                applyChange(change)
              }
            },
            props.report,
          )
          .then(async (dispose) => {
            if (disposed) {
              await dispose()
            } else {
              stop = dispose
            }
          })
          .catch(props.report)
      }
      onCleanup(() => {
        disposed = true
        stop?.().catch(props.report)
      })
    }),
  )
  createEffect(
    on([pending, props.blocked], ([paths, blocked]) => {
      if (blocked || paths?.length === 0) {
        return
      }
      setPending([])
      const current = props.session()
      if (current === null || !('document' in current)) {
        return
      }
      const {path} = current.document.location
      const normalized = current.workspace.startsWith('/') ? path : path.replaceAll('\\', '/')
      if (paths?.includes(normalized)) {
        props.refresh().catch(props.report)
      } else if (paths === null || paths.some((parent) => normalized.startsWith(`${parent}/`))) {
        props.refresh('check').catch(props.report)
      }
    }),
  )
  return {baselineRevision, changesRevision, treeRevision, workspaceRevision}
}
