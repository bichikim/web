import {type Accessor, createMemo} from 'solid-js'
import type {useTreeListing} from '../use-tree-listing'
import type {FileTreeNode} from './types'

interface UseFolderRowsProps {
  readonly directories: Accessor<readonly string[] | undefined>
  readonly listing: Pick<ReturnType<typeof useTreeListing>, 'loaded' | 'pending'>
  readonly lookup: Accessor<ReadonlyMap<string, FileTreeNode>>
  readonly paths: Accessor<string[]>
}

type FolderStatus = 'empty' | 'loading'
const STATUS_SUFFIX = '/\0'

/** Gives folder status rows a virtual height without adding them to keyboard navigation. */
export const useFolderRows = (props: UseFolderRowsProps) => {
  const statuses = createMemo(() => {
    const result = new Map<string, FolderStatus>()
    const nodes = props.lookup()
    for (const path of props.directories() ?? []) {
      const node = nodes.get(path)
      if (node?.kind === 'directory' && node.children.length === 0) {
        if (props.listing.loaded(path)) {
          result.set(path, 'empty')
        } else if (props.listing.pending()) {
          result.set(path, 'loading')
        }
      }
    }
    return result
  })
  const rows = createMemo(() => {
    const paths = props.paths()
    const placeholders = statuses()
    return placeholders.size === 0
      ? paths
      : paths.flatMap((path) =>
          placeholders.has(path) ? [path, `${path}${STATUS_SUFFIX}`] : [path],
        )
  })
  return {
    folderStatus: (path: string) => statuses().get(path),
    rows,
    statusRow: (path: string) =>
      path.endsWith(STATUS_SUFFIX)
        ? statuses().get(path.slice(0, -STATUS_SUFFIX.length))
        : undefined,
  }
}
