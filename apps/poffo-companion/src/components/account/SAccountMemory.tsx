import {Show} from 'solid-js'
import {SButton} from '../controls/SButton'

interface SAccountMemoryProps {
  readonly confirming: boolean
  readonly deleting: boolean
  readonly disabled: boolean
  readonly text: string
  readonly onCancel: () => void
  readonly onConfirm: () => void
  readonly onSelect: () => void
}

export const SAccountMemory = (props: SAccountMemoryProps) => (
  <li class="grid min-w-0 gap-2 border-0 border-b border-solid border-ui-line pb-3">
    <p class="m-0 break-words whitespace-pre-wrap leading-normal">{props.text}</p>
    <Show when={props.confirming}>
      <p class="m-0 text-ui-muted">이 기억을 지울까요?</p>
    </Show>
    <div class="flex flex-wrap justify-end gap-2">
      <Show when={props.confirming}>
        <SButton disabled={props.disabled} onClick={props.onCancel}>
          취소
        </SButton>
      </Show>
      <SButton
        variant={props.confirming ? 'secondary' : 'plain'}
        disabled={props.disabled}
        pending={props.deleting}
        pendingLabel="기억 삭제 중…"
        onClick={props.confirming ? props.onConfirm : props.onSelect}
      >
        {props.confirming ? '삭제하기' : '삭제'}
      </SButton>
    </div>
  </li>
)
