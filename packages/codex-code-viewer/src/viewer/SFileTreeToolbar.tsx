import {STooltip} from './STooltip'
import {useTranslations} from './locale/use-translations'
import {untrack} from 'solid-js'
import type {ViewerConnection, WorkspaceEntry} from '../shared/contracts'
import {FILE_TREE_VIEWS, type FileTreeView} from './file-tree/types'
import type {MessageKey} from './locale/types'
import type {ViewerPort} from './types'
import {SIcon} from './SIcon'
import {SFileCreationDialog} from './SFileCreationDialog'
import {SSelect} from './SSelect'
import {useFileCreation} from './use-file-creation'

interface SFileTreeToolbarProps {
  readonly changesAvailable?: boolean
  readonly changeBase?: string
  readonly view: FileTreeView
  readonly onViewChange: (view: FileTreeView) => void
  readonly canReveal: boolean
  readonly onCreated: (entry: WorkspaceEntry) => Promise<void>
  readonly onRefresh?: () => void
  readonly refreshing?: boolean
  readonly onReveal: () => void
  readonly parent: string
  readonly port: ViewerPort
  readonly session?: ViewerConnection
  readonly visible: boolean
}
const VIEW_LABELS: Readonly<Record<FileTreeView, MessageKey>> = {
  all: '모두 보기',
  'all-with-changes': '모든 파일 + 변경 사항',
  'changes-only': 'Git 변경 파일만 보기',
}

export const SFileTreeToolbar = (props: SFileTreeToolbarProps) => {
  const t = useTranslations()
  const viewLabel = (view: FileTreeView): string => t(VIEW_LABELS[view])
  const viewTooltip = () => {
    const view = props.view
    const base = props.changeBase
    const label = viewLabel(view)
    return view === 'all' || base === undefined ? label : `${label} · ${base}`
  }
  const creation = useFileCreation({
    onCreated: (entry) => props.onCreated(entry),
    parent: () => props.parent,
    port: untrack(() => props.port),
    session: () => props.session ?? null,
    visible: () => props.visible,
  })
  return (
    <>
      <div class="mx-2 mb-1 flex items-center gap-1">
        <SSelect
          label={t('파일 보기')}
          highlighted={props.view !== 'all'}
          icon={<span aria-hidden="true" class="i-tabler-filter" />}
          options={props.changesAvailable ? FILE_TREE_VIEWS : []}
          optionLabel={viewLabel}
          tooltip={viewTooltip()}
          value={props.view}
          onChange={(view) => props.onViewChange(view)}
        />
        <STooltip content={t('새 파일')}>
          {(description) => (
            <button
              aria-describedby={description}
              aria-label={t('새 파일')}
              class="ui-icon-button"
              disabled={!props.session}
              onClick={() => creation.open('file')}
              type="button"
            >
              <SIcon name="newFile" />
            </button>
          )}
        </STooltip>
        <STooltip content={t('새 폴더')}>
          {(description) => (
            <button
              aria-describedby={description}
              aria-label={t('새 폴더')}
              class="ui-icon-button"
              disabled={!props.session}
              onClick={() => creation.open('directory')}
              type="button"
            >
              <SIcon name="newFolder" />
            </button>
          )}
        </STooltip>
        <STooltip content={t('파일 트리 새로고침')}>
          {(description) => (
            <button
              aria-describedby={description}
              aria-label={t('파일 트리 새로고침')}
              class="ui-icon-button"
              disabled={!props.session || props.refreshing || props.onRefresh === undefined}
              onClick={() => props.onRefresh?.()}
              type="button"
            >
              <SIcon name="refresh" />
            </button>
          )}
        </STooltip>
        <STooltip content={t('현재 파일 위치로 이동')} class="ml-auto">
          {(description) => (
            <button
              aria-describedby={description}
              aria-label={t('현재 파일 위치로 이동')}
              class="ui-icon-button"
              disabled={!props.canReveal}
              onClick={() => props.onReveal()}
              type="button"
            >
              <SIcon name="target" />
            </button>
          )}
        </STooltip>
      </div>
      <SFileCreationDialog creation={creation} />
    </>
  )
}
