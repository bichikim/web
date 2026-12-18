import {createResource, createSignal, For, onCleanup, Show} from 'solid-js'
import type {CompanionMemoryPage} from '../../../../poffo/src/companion/memory'
import {cloudAccount} from '../../features/conversation'
import {SButton} from '../controls/SButton'
import {SAccountMemory} from './SAccountMemory'

interface SAccountMemoriesProps {
  readonly onAccessRequired: (reason: 'login' | 'preview-access') => void
}

type PendingAction = 'more' | 'delete'

export const SAccountMemories = (props: SAccountMemoriesProps) => {
  const [error, setError] = createSignal<string | null>(null)
  const [selected, setSelected] = createSignal<string | null>(null)
  const [pending, setPending] = createSignal<PendingAction | null>(null)
  const [content, setContent] = createSignal<HTMLElement | null>(null)
  let active = true
  onCleanup(() => {
    active = false
  })

  const reportError = (cause: unknown, message: string) => {
    if (active) {
      if (cause === 'login' || cause === 'preview-access') {
        props.onAccessRequired(cause)
      } else {
        setError(message)
      }
    }
  }
  const [page, {mutate, refetch}] = createResource(async () => {
    setError(null)
    try {
      return await cloudAccount.listMemories()
    } catch (cause) {
      reportError(cause, '기억을 불러오지 못했어요.')
      return null
    }
  })
  const busy = () => pending() !== null
  const run = async (
    action: PendingAction,
    operation: () => Promise<CompanionMemoryPage>,
    message: string,
  ) => {
    if (busy()) {
      return
    }
    setPending(action)
    setError(null)
    try {
      mutate(await operation())
      if (action === 'delete') {
        setSelected(null)
        content()?.focus({preventScroll: true})
      }
    } catch (cause) {
      reportError(cause, message)
    } finally {
      setPending(null)
    }
  }
  const loadMore = () => {
    const current = page()
    if (current === null || current === undefined || current.nextCursor === null) {
      return
    }
    const before = current.nextCursor
    return run(
      'more',
      async () => {
        const next = await cloudAccount.listMemories(before)
        return {...next, memories: [...current.memories, ...next.memories]}
      },
      '기억을 불러오지 못했어요.',
    )
  }
  const deleteSelected = () => {
    const id = selected()
    const current = page()
    if (id === null || current === null || current === undefined) {
      return
    }
    return run(
      'delete',
      async () => {
        await cloudAccount.deleteMemory(id)
        return {...current, memories: current.memories.filter((memory) => memory.id !== id)}
      },
      '기억을 삭제하지 못했어요. 다시 시도해 주세요.',
    )
  }

  return (
    <section ref={setContent} class="grid min-w-0 gap-3" aria-label="장기기억 목록" tabindex={-1}>
      <Show when={page.loading}>
        <p role="status" class="m-0 text-ui-muted">
          기억 불러오는 중…
        </p>
      </Show>
      <Show when={error()}>
        <p role="alert" class="m-0 text-ui-danger">
          {error()}
        </p>
      </Show>
      <Show when={page() === null && !page.loading}>
        <SButton onClick={() => refetch()}>다시 시도</SButton>
      </Show>
      <Show when={page()}>
        {(current) => (
          <>
            <Show when={current().memories.length > 0}>
              <ul class="m-0 grid list-none gap-3 p-0" role="list">
                <For each={current().memories}>
                  {(memory) => (
                    <SAccountMemory
                      text={memory.text}
                      confirming={selected() === memory.id}
                      disabled={busy()}
                      deleting={pending() === 'delete' && selected() === memory.id}
                      onCancel={() => setSelected(null)}
                      onConfirm={deleteSelected}
                      onSelect={() => setSelected(memory.id)}
                    />
                  )}
                </For>
              </ul>
            </Show>
            <Show when={current().memories.length === 0 && current().nextCursor === null}>
              <p class="m-0 text-ui-muted">저장된 기억이 없어요.</p>
            </Show>
            <Show when={current().nextCursor}>
              <SButton
                disabled={busy()}
                pending={pending() === 'more'}
                pendingLabel="기억 불러오는 중…"
                onClick={loadMore}
              >
                더 보기
              </SButton>
            </Show>
          </>
        )}
      </Show>
    </section>
  )
}
