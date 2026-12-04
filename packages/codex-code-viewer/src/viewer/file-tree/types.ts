import type {ChangeKind} from '../../shared/change-contracts'
export interface FileTreeFolder {
  children: FileTreeNode[]
  kind: 'directory'
  name: string
  path: string
}
export interface FileTreeFile {
  change?: ChangeKind
  kind: 'file'
  name: string
  openable: boolean
  path: string
}
export type FileTreeNode = FileTreeFolder | FileTreeFile
export const FILE_TREE_VIEWS = ['all', 'all-with-changes', 'changes-only'] as const
export type FileTreeView = (typeof FILE_TREE_VIEWS)[number]
