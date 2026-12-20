import {useMinuteClock} from 'src/hooks/use-minute-clock'
import {usePendingDeleteConfirmation} from 'src/hooks/use-pending-delete-confirmation'
import {formatMediumDateTime} from 'src/utils/format-medium-date-time'
import {KeyedList} from '../keyed-list'
import {cx} from 'class-variance-authority'
import {createMemo, createSignal, For, Show} from 'solid-js'

import type {PFeedController} from '../../features/focus-room-feed'
import {isSupportedFeedUrl} from '../../features/focus-room-feed/schema'
import * as m from '@paraglide/message'
import {getLocale} from '@paraglide/runtime'

interface FeedIssueMessageSource {
  readonly contentLength: number
  readonly status: string
}

const getFeedIssueMessage = (item: FeedIssueMessageSource) =>
  item.status === 'too-long'
    ? m.settings_feed_issue_too_long({count: item.contentLength.toLocaleString(getLocale())})
    : m.settings_feed_issue_failed()

const CLASSES = {
  feedSettingsDialogueActions: cx(
    'flex flex-none gap-[0.4rem]',
    '[&_button]:inline-flex [&_button]:min-h-8 [&_button]:box-border',
    '[&_button]:cursor-pointer [&_button]:items-center',
    '[&_button]:border [&_button]:border-solid [&_button]:border-border',
    '[&_button]:rounded-control [&_button]:bg-transparent [&_button]:py-0',
    '[&_button]:px-3 [&_button]:text-foreground',
    '[&_button]:[font:inherit] [&_button]:text-sm [&_button]:leading-5 [&_button]:font-bold',
    '[&_button]:no-underline [&_button:hover]:border-highlight',
    '[&_[data-pomo-feed-delete-confirm]]:border-danger/50',
    '[&_[data-pomo-feed-delete-confirm]]:text-danger',
    '[&_[data-pomo-feed-delete-confirm]:hover]:border-danger',
    '[&_[data-pomo-feed-delete-confirm]:hover]:bg-danger/10',
    'max-sm:w-full max-sm:flex-wrap',
    'max-sm:[&_button]:w-auto max-sm:[&_button]:[flex:1_1_5rem]',
    'max-sm:[&_button]:justify-center',
  ),
  feedSettingsDialogueCopy: cx(
    'grid min-w-0 flex-1 gap-[0.2rem]',
    '[&_strong]:overflow-hidden [&_strong]:text-foreground [&_strong]:text-base [&_strong]:leading-6',
    '[&_strong]:text-ellipsis [&_strong]:whitespace-nowrap',
    '[&_small]:text-muted-foreground [&_small]:text-sm [&_small]:leading-[1.45]',
  ),
  feedSettingsDialogueList: cx(
    'grid gap-[0.65rem] m-0 p-0 list-none [&_>_li]:flex',
    'settings-compact:gap-2 settings-compact:[&_>_li]:gap-2',
    '[&_>_li]:items-center [&_>_li]:gap-3 [&_>_li]:border [&_>_li]:border-solid',
    '[&_>_li]:border-content-border [&_>_li]:rounded-panel [&_>_li]:bg-content-surface',
    '[&_>_li]:px-4 [&_>_li]:py-3',
    'max-sm:[&_>_li]:items-stretch max-sm:[&_>_li]:flex-col',
  ),
  feedSettingsEmpty: cx(
    'm-0 rounded-panel bg-content-surface',
    'p-5 text-muted-foreground text-sm leading-[1.5] text-center settings-compact:p-4',
    'border border-dashed border-border',
  ),
  feedSettingsIssueHeading: cx(
    'flex items-center gap-[0.45rem] [&_h4]:m-0',
    '[&_h4]:text-foreground [&_h4]:text-base [&_h4]:leading-6 [&_span]:text-muted-foreground',
    '[&_span]:text-sm [&_span]:leading-5',
  ),
  feedSettingsIssueList: cx(
    'grid gap-[0.65rem] m-0 p-0 list-none [&_>_li]:flex',
    'settings-compact:gap-2 settings-compact:[&_>_li]:gap-2',
    '[&_>_li]:items-center [&_>_li]:gap-3 [&_>_li]:border [&_>_li]:border-solid',
    '[&_>_li]:border-content-border [&_>_li]:rounded-panel [&_>_li]:bg-content-surface',
    '[&_>_li]:px-4 [&_>_li]:py-3 [&_>_li_>_span]:grid',
    '[&_>_li_>_span]:min-w-0 [&_>_li_>_span]:flex-1 [&_>_li_>_span]:gap-[0.2rem]',
    '[&_strong]:overflow-hidden [&_strong]:text-foreground [&_strong]:text-base [&_strong]:leading-6',
    '[&_strong]:text-ellipsis [&_strong]:whitespace-nowrap',
    '[&_small]:text-muted-foreground [&_small]:text-sm [&_small]:leading-[1.45]',
    '[&_a]:inline-flex [&_a]:min-h-8 [&_a]:box-border [&_a]:cursor-pointer [&_a]:items-center',
    '[&_a]:border [&_a]:border-solid [&_a]:border-border [&_a]:rounded-control',
    '[&_a]:bg-transparent [&_a]:py-0 [&_a]:px-3',
    '[&_a]:text-foreground [&_a]:[font:inherit] [&_a]:text-sm [&_a]:leading-5 [&_a]:font-bold',
    '[&_a]:no-underline [&_a:hover]:border-highlight',
    '[&_>_li]:border-[rgb(232_174_114_/_22%)] max-sm:[&_>_li]:items-stretch',
    'max-sm:[&_>_li]:flex-col max-sm:[&_a]:w-full',
    'max-sm:[&_a]:justify-center',
  ),
  feedSettingsListenedState: cx(
    'text-highlight font-bold',
    '[&[data-listened]]:text-muted-foreground',
  ),
  feedSettingsListHeading: cx(
    '[&_h4]:m-0 [&_h4]:text-foreground',
    '[&_h4]:text-base [&_h4]:leading-6 [&_h4]:font-[750] flex items-center gap-[0.45rem]',
    'border-t border-solid border-border pt-4',
    '[&_>_span]:text-muted-foreground [&_>_span]:text-sm [&_>_span]:leading-5',
  ),
  feedSettingsLoadMore: cx(
    'min-h-9 cursor-pointer justify-self-center',
    'border border-solid border-border rounded-control bg-transparent',
    'py-0 px-4 text-muted-foreground [font:inherit]',
    'text-sm leading-5 font-bold [&:hover]:border-highlight',
    '[&:hover]:text-foreground [&:focus-visible]:outline-2 ' +
      '[&:focus-visible]:outline-solid [&:focus-visible]:outline-highlight',
    '[&:focus-visible]:[outline-offset:0.125rem]',
  ),
  feedSettingsMessage: cx(
    'm-0 rounded-panel',
    'bg-content-surface p-5 text-muted-foreground text-sm settings-compact:p-4',
    'leading-[1.5] text-center',
  ),
  feedSettingsRefresh: cx(
    'inline-flex min-h-8 cursor-pointer items-center gap-[0.3rem]',
    'ml-auto border border-solid border-border rounded-control',
    'bg-transparent py-0 px-3 text-muted-foreground [font:inherit]',
    'text-sm leading-5 font-bold [&:hover]:border-highlight',
    '[&:hover]:text-foreground [&:focus-visible]:outline-2 ' +
      '[&:focus-visible]:outline-solid [&:focus-visible]:outline-highlight',
    '[&:focus-visible]:[outline-offset:0.125rem]',
  ),
} as const

const MINUTES_PER_HOUR = 60
const SECONDS_PER_MINUTE = 60
const MILLISECONDS_PER_SECOND = 1000
const MINUTE_MS = SECONDS_PER_MINUTE * MILLISECONDS_PER_SECOND
const HOUR_MS = MINUTES_PER_HOUR * MINUTE_MS
const DIALOGUE_PAGE_SIZE = 20

export interface PFeedDialogueListProps {
  /** 구독 중인 피드 ID로 표시 목록을 제한한다. 생략하면 전달된 대화를 모두 보여 준다. */
  readonly connectionIds?: readonly string[]
  readonly controller: PFeedController
}

const formatPublishedAt = (value: string) =>
  formatMediumDateTime(value, getLocale() === 'ko' ? 'ko-KR' : 'en-US')

const formatRemaining = (value: string, now: number) => {
  const remainingMilliseconds = Date.parse(value) - now
  if (remainingMilliseconds <= 0) {
    return m.settings_feed_cleanup_next()
  }

  if (remainingMilliseconds < HOUR_MS) {
    const minutes = Math.ceil(remainingMilliseconds / MINUTE_MS)
    return minutes === 1
      ? m.settings_feed_cleanup_minutes_one()
      : m.settings_feed_cleanup_minutes({minutes})
  }

  const hours = Math.ceil(remainingMilliseconds / HOUR_MS)
  return hours === 1 ? m.settings_feed_cleanup_hours_one() : m.settings_feed_cleanup_hours({hours})
}

const formatLoadMore = (count: number) =>
  count === 1 ? m.settings_feed_load_more_one() : m.settings_feed_load_more({count})

const FeedIssueList = (props: {readonly issues: ReturnType<PFeedController['issues']>}) => (
  <Show when={props.issues.length > 0}>
    <div class={CLASSES.feedSettingsIssueHeading}>
      <h4 id="pomo-feed-issues-title">{m.settings_feed_issues()}</h4>
      <span>{m.settings_count({count: props.issues.length})}</span>
    </div>
    <ul aria-labelledby="pomo-feed-issues-title" class={CLASSES.feedSettingsIssueList}>
      <For each={props.issues}>
        {(item) => (
          <li>
            <span>
              <strong>{item.itemTitle}</strong>
              <small>{getFeedIssueMessage(item)}</small>
            </span>
            <Show when={isSupportedFeedUrl(item.sourceUrl)}>
              <a href={item.sourceUrl} rel="noreferrer" target="_blank">
                {m.settings_feed_open_source()}
              </a>
            </Show>
          </li>
        )}
      </For>
    </ul>
  </Show>
)

const listenToDialogue = (controller: PFeedController, dialogueId: string) => {
  controller.listen(dialogueId).catch((error: unknown) => {
    console.error('Failed to play saved feed dialogue.', error)
  })
}

const filterSubscribedDialogues = (
  dialogues: ReturnType<PFeedController['dialogues']>,
  connectionIds: readonly string[] | undefined,
) => {
  if (connectionIds === undefined) {
    return dialogues
  }
  const subscribedIds = new Set(connectionIds)
  return dialogues.filter(({metadata}) => subscribedIds.has(metadata.feedConnectionId))
}

export const PFeedDialogueList = (props: PFeedDialogueListProps) => {
  const [visibleDialogueCount, setVisibleDialogueCount] = createSignal(DIALOGUE_PAGE_SIZE)
  const deletion = usePendingDeleteConfirmation()
  const [deleteError, setDeleteError] = createSignal<string | null>(null)
  const [refreshButton, setRefreshButton] = createSignal<HTMLButtonElement>()
  const [dialogueList, setDialogueList] = createSignal<HTMLUListElement>()
  const subscribedDialogues = createMemo(() =>
    filterSubscribedDialogues(props.controller.dialogues(), props.connectionIds),
  )
  const visibleDialogues = createMemo(() => subscribedDialogues().slice(0, visibleDialogueCount()))
  const now = useMinuteClock(() => visibleDialogues().length > 0)
  const hiddenDialogueCount = () =>
    Math.max(0, subscribedDialogues().length - visibleDialogueCount())
  const nextDialogueCount = () => Math.min(DIALOGUE_PAGE_SIZE, hiddenDialogueCount())
  const cancelDelete = () => {
    deletion.cancel()
    setDeleteError(null)
  }
  const handleDelete = async (dialogueId: string, confirmButton: HTMLButtonElement) => {
    setDeleteError(null)
    const rowIndex = visibleDialogues().findIndex((item) => item.dialogue.id === dialogueId)
    const document = confirmButton.ownerDocument
    const restoreFocus = document.activeElement === confirmButton

    try {
      await props.controller.onDeleteDialogue(dialogueId)
      deletion.cancel()
      if (restoreFocus && document.activeElement === document.body) {
        const rows = dialogueList()?.children
        const row = rows?.item(rowIndex) ?? rows?.item(rowIndex - 1)
        const nextButton = row?.querySelector('button') ?? refreshButton()
        nextButton?.focus()
      }
    } catch (error: unknown) {
      console.error('Failed to delete saved feed dialogue.', error)
      setDeleteError(m.settings_feed_dialogue_delete_failed())
    }
  }

  return (
    <>
      <div class={CLASSES.feedSettingsListHeading}>
        <h4 id="pomo-feed-dialogues-title">{m.settings_feed_dialogues()}</h4>
        <span>{m.settings_count({count: subscribedDialogues().length})}</span>
        <button
          class={CLASSES.feedSettingsRefresh}
          onClick={() => props.controller.syncNow()}
          ref={setRefreshButton}
          type="button"
        >
          <span aria-hidden="true" class="i-tabler-refresh size-4" />
          {m.settings_feed_check_now()}
        </button>
      </div>
      <Show
        when={subscribedDialogues().length > 0}
        fallback={<p class={CLASSES.feedSettingsEmpty}>{m.settings_feed_empty()}</p>}
      >
        <ul
          aria-labelledby="pomo-feed-dialogues-title"
          class={CLASSES.feedSettingsDialogueList}
          ref={setDialogueList}
        >
          <KeyedList each={visibleDialogues()} by={(item) => item.dialogue.id}>
            {(item) => (
              <li>
                <span class={CLASSES.feedSettingsDialogueCopy}>
                  <strong>{item().metadata.itemTitle}</strong>
                  <small>
                    {item().metadata.sourceTitle} · {formatPublishedAt(item().metadata.publishedAt)}{' '}
                    ·{' '}
                    <span
                      class={CLASSES.feedSettingsListenedState}
                      data-listened={item().metadata.listenedAt === null ? undefined : ''}
                    >
                      {item().metadata.listenedAt === null
                        ? m.settings_feed_not_listened()
                        : m.settings_feed_listened()}
                    </span>{' '}
                    · {formatRemaining(item().metadata.expiresAt, now())}
                  </small>
                </span>
                <span class={CLASSES.feedSettingsDialogueActions}>
                  <button
                    aria-busy={props.controller.isListening()}
                    disabled={props.controller.isListening()}
                    onClick={() => listenToDialogue(props.controller, item().dialogue.id)}
                    type="button"
                  >
                    {item().metadata.listenedAt === null
                      ? m.settings_feed_listen()
                      : m.settings_feed_listen_again()}
                  </button>
                  <Show
                    when={deletion.pendingId() === item().dialogue.id}
                    fallback={
                      <button
                        aria-label={m.settings_feed_dialogue_delete_label({
                          title: item().metadata.itemTitle,
                        })}
                        onClick={() => {
                          setDeleteError(null)
                          deletion.request(item().dialogue.id)
                        }}
                        type="button"
                      >
                        {m.settings_feed_delete()}
                      </button>
                    }
                  >
                    <button onClick={cancelDelete} type="button">
                      {m.settings_feed_cancel()}
                    </button>
                    <button
                      aria-label={m.settings_feed_dialogue_delete_confirm_label({
                        title: item().metadata.itemTitle,
                      })}
                      data-pomo-feed-delete-confirm=""
                      onClick={(event) => handleDelete(item().dialogue.id, event.currentTarget)}
                      type="button"
                    >
                      {m.settings_feed_delete_confirm()}
                    </button>
                  </Show>
                </span>
              </li>
            )}
          </KeyedList>
        </ul>
        <Show when={hiddenDialogueCount() > 0}>
          <button
            class={CLASSES.feedSettingsLoadMore}
            onClick={() => setVisibleDialogueCount((count) => count + DIALOGUE_PAGE_SIZE)}
            type="button"
          >
            {formatLoadMore(nextDialogueCount())}
          </button>
        </Show>
      </Show>
      <Show when={deleteError()}>
        {(message) => (
          <p aria-live="polite" class={CLASSES.feedSettingsMessage} role="status">
            {message()}
          </p>
        )}
      </Show>
      <FeedIssueList issues={props.controller.issues()} />
    </>
  )
}
