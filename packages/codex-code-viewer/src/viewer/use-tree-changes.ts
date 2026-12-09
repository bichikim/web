import {type Accessor, createEffect, createMemo, createSignal, on} from 'solid-js'
import type {CodeLocation, CodeSource, ViewerConnection} from '../shared/contracts'
import type {ChangedFile} from '../shared/change-contracts'
import type {FileTreeView} from './file-tree/types'
import type {ViewerPort} from './types'
import {useWorkspaceChanges} from './use-workspace-changes'

interface UseTreeChangesProps {
  readonly port: ViewerPort
  readonly session: Accessor<ViewerConnection | null>
  readonly revision: Accessor<number>
  readonly sources: Accessor<readonly CodeSource[]>
  readonly visible?: Accessor<boolean>
  readonly files: Accessor<readonly ChangedFile[] | undefined>
  readonly available: Accessor<boolean | undefined>
  readonly base: Accessor<string | undefined>
  readonly onOpen: (location: CodeLocation) => void
  readonly onDeleted?: (path: string) => void
  readonly onError: (error: unknown) => void
}

/** Owns changed-only filtering and deleted-file previews separately from the cached disk tree. */
export const useTreeChanges = (props: UseTreeChangesProps) => {
  const git = useWorkspaceChanges(props)
  const [selected, setSelected] = createSignal<FileTreeView>('all')
  const files = createMemo(() => props.files() ?? git.files())
  const available = () => props.available() ?? git.available()
  const view = createMemo<FileTreeView>(() => (available() ? selected() : 'all'))
  const showsChanges = () => view() !== 'all'
  const visibleFiles = createMemo(() => (showsChanges() ? files() : []))
  const workspace = createMemo(() => props.session()?.workspace)
  createEffect(on(workspace, () => setSelected('all')))
  const open = (location: CodeLocation): void => {
    if (
      showsChanges() &&
      files().some((file) => file.path === location.path && file.kind === 'deleted')
    ) {
      props.onDeleted?.(location.path)
    } else {
      props.onOpen(location)
    }
  }
  return {
    available,
    base: () => props.base() ?? git.base(),
    changedOnly: () => view() === 'changes-only',
    deletedPaths: () =>
      showsChanges()
        ? files()
            .filter((file) => file.kind === 'deleted')
            .map((file) => `${props.session()?.workspace.replace(/\/$/u, '')}/${file.path}`)
        : [],
    files: visibleFiles,
    includePath: (path: string): void => {
      if (view() === 'changes-only' && !files().some((file) => file.path === path)) {
        setSelected('all-with-changes')
      }
    },
    open,
    refreshing: () => showsChanges() && git.pending(),
    refreshTree: (reload: () => Promise<void>): void => {
      const current = view()
      if (current !== 'all') {
        git.refresh()
      }
      if (current !== 'changes-only') {
        reload()
      }
    },
    select: (value: FileTreeView): void => {
      setSelected(value)
    },
    view,
  }
}
