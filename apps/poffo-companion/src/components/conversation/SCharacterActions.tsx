import {Index, Show} from 'solid-js'
import type {ContextAction} from '../../../../wallpaper/src/features/semantics/types'
import {SSwitch} from '../controls/SSwitch'

interface SCharacterActionsProps {
  readonly actions: readonly ContextAction[]
  readonly loading?: boolean | undefined
  readonly onToggle: (id: string) => void
}

export const SCharacterActions = (props: SCharacterActionsProps) => (
  <div aria-label="캐릭터 동작" role="group">
    <Show
      when={props.actions.length > 0}
      fallback={
        <p class="m-0 px-3 py-2 text-sm text-ui-muted" role="status">
          {props.loading ? '동작을 불러오는 중…' : '사용할 수 있는 동작이 없어요.'}
        </p>
      }
    >
      <Index each={props.actions}>
        {(action) => (
          <label
            class="flex min-h-11 cursor-pointer items-center justify-between gap-3
                  rounded-lg px-3 py-1 text-sm hover:bg-ui-hover"
          >
            <span class="min-w-0 break-words">{action().label}</span>
            <SSwitch
              checked={action().checked}
              label={action().label}
              onChange={() => props.onToggle(action().id)}
            />
          </label>
        )}
      </Index>
    </Show>
  </div>
)
