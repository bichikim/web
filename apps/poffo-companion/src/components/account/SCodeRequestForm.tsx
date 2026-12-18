import type {JSX} from 'solid-js'
import {SButton} from '../controls/SButton'

interface SCodeRequestFormProps {
  readonly email?: string
  readonly pending?: boolean
  readonly onEmail?: (value: string) => void
  readonly onSubmit?: JSX.EventHandler<HTMLFormElement, SubmitEvent>
}

export const SCodeRequestForm = (props: SCodeRequestFormProps) => {
  const handleSubmit: JSX.EventHandler<HTMLFormElement, SubmitEvent> = (event) =>
    props.onSubmit?.(event)
  return (
    <form class="grid gap-2" onSubmit={handleSubmit}>
      <label class="grid gap-1.5">
        <span>컴페니언 계정 이메일</span>
        <input
          class="companion-field"
          type="email"
          required
          autocomplete="email"
          maxlength={254}
          disabled={props.pending}
          value={props.email}
          onInput={(event) => props.onEmail?.(event.currentTarget.value)}
        />
      </label>
      <SButton
        type="submit"
        variant="primary"
        pending={props.pending}
        pendingLabel="인증 코드 요청 중…"
      >
        인증 코드 받기
      </SButton>
    </form>
  )
}
