import {createEffect, createMemo, createSignal, For, on, Show, untrack} from 'solid-js'
import {cx} from 'class-variance-authority'
import * as m from '@paraglide/message'

import {
  FEATURE_REQUEST_STATUSES,
  type FeatureRequest,
  type FeatureRequestStatus,
} from '../../features/feature-requests'
import type {AdminFeatureRequestStatusInput} from '../../features/feature-requests/use-admin-feature-requests'
import {getStatusLabel} from '../feature-requests/get-status-label'

interface AdminFeatureRequestCardProps {
  readonly disabled: boolean
  readonly onSave: (input: AdminFeatureRequestStatusInput) => Promise<string | null>
  readonly request: FeatureRequest
}

export const AdminFeatureRequestCard = (props: AdminFeatureRequestCardProps) => {
  const [status, setStatus] = createSignal<FeatureRequestStatus>(
    untrack(() => props.request.status),
  )
  const [targetVoteCount, setTargetVoteCount] = createSignal(
    untrack(() => props.request.targetVoteCount?.toString() ?? '10'),
  )
  const [errorMessage, setErrorMessage] = createSignal<string | null>(null)
  const [targetError, setTargetError] = createSignal(false)
  const statusSource = createMemo(() => props.request.status)
  const targetSource = createMemo(() => props.request.targetVoteCount)
  const requestId = createMemo(() => props.request.id)
  createEffect(
    on(
      [requestId, statusSource, targetSource],
      ([, status, target]) => {
        setStatus(status)
        setTargetVoteCount(target?.toString() ?? '10')
        setErrorMessage(null)
        setTargetError(false)
      },
      {defer: true},
    ),
  )
  const requiresTarget = () => status() === 'voting' || status() === 'confirmed'
  const visibleError = () =>
    targetError() && requiresTarget() ? m.admin_feature_request_target_invalid() : errorMessage()
  const isApproving = createMemo(
    () => props.request.status === 'requested' && status() !== 'requested',
  )

  const handleSave = async (event: SubmitEvent) => {
    event.preventDefault()
    if (props.disabled) {
      return
    }
    setErrorMessage(null)
    setTargetError(false)
    const targetRequired = requiresTarget()
    const parsedTarget = targetRequired ? Number(targetVoteCount()) : null

    if (
      targetRequired &&
      (parsedTarget === null || !Number.isInteger(parsedTarget) || parsedTarget < 1)
    ) {
      setTargetError(true)
      return
    }

    const message = await props.onSave({
      requestId: props.request.id,
      status: status(),
      targetVoteCount: parsedTarget,
    })
    setErrorMessage(message)
  }

  return (
    <article class="grid gap-5 rounded-5 border border-white/10 bg-white/4 p-5">
      <header>
        <div class="flex flex-wrap items-center gap-2">
          <span
            class={cx(
              'text-xs font-750',
              props.request.status === 'requested'
                ? 'rounded-full bg-#e8bc88 px-2.5 py-1 text-#17130f'
                : 'text-#e8bc88',
            )}
          >
            {getStatusLabel(props.request.status)}
          </span>
          <span class="text-xs text-white/45">
            · {m.feature_request_vote_count({count: props.request.voteCount})}
          </span>
        </div>
        <h2 class="mb-0 mt-2 text-lg font-750">{props.request.title}</h2>
        <Show when={props.request.description}>
          <p class="mb-0 mt-2 whitespace-pre-wrap text-sm leading-6 text-white/60">
            {props.request.description}
          </p>
        </Show>
      </header>

      <Show when={props.request.status === 'requested'}>
        <p class="m-0 text-sm leading-6 text-white/75">
          {m.admin_feature_request_pending_description()}
        </p>
      </Show>

      <form class="grid gap-4 border-t border-white/10 pt-4" onSubmit={handleSave}>
        <fieldset class="grid gap-2" disabled={props.disabled}>
          <legend class="text-sm font-700">{m.admin_feature_request_status_change()}</legend>
          <div class="flex flex-wrap gap-2">
            <For each={FEATURE_REQUEST_STATUSES}>
              {(option) => (
                <button
                  aria-pressed={status() === option}
                  class={
                    'rounded-2 border border-white/15 bg-white/5 px-3 py-2 text-xs font-700 ' +
                    'transition hover:bg-white/10 aria-pressed:border-#e8bc88 ' +
                    'aria-pressed:bg-#e8bc88/15 aria-pressed:text-#f3d1a9'
                  }
                  onClick={() => setStatus(option)}
                  type="button"
                >
                  {getStatusLabel(option)}
                </button>
              )}
            </For>
          </div>
        </fieldset>

        <Show when={requiresTarget()}>
          <label class="grid gap-2 text-sm font-700">
            {m.admin_feature_request_vote_goal()}
            <input
              class={
                'h-10 rounded-2 border border-white/15 bg-black/15 px-3 text-sm text-white ' +
                'outline-none focus:border-#e8bc88'
              }
              disabled={props.disabled}
              min="1"
              onInput={(event) => setTargetVoteCount(event.currentTarget.value)}
              type="number"
              value={targetVoteCount()}
            />
          </label>
        </Show>

        <div class="flex flex-wrap items-center gap-3">
          <button
            class={
              'h-10 rounded-2 border border-#e8bc88/50 bg-#e8bc88/15 px-4 text-sm font-700 ' +
              'text-#f3d1a9 transition hover:bg-#e8bc88/25 ' +
              'disabled:cursor-not-allowed disabled:opacity-50'
            }
            disabled={props.disabled}
            type="submit"
          >
            {props.disabled
              ? m.admin_feature_request_saving()
              : isApproving()
                ? m.admin_feature_request_approve()
                : m.admin_feature_request_save()}
          </button>
          <Show when={visibleError()}>
            {(message) => (
              <span class="text-sm text-#ff9e8f" role="alert">
                {message()}
              </span>
            )}
          </Show>
        </div>
      </form>
    </article>
  )
}
