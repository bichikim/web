import {Show} from 'solid-js'
import type {VoiceStatus} from '@winter-love/voice-readout/readout'
import {SSpeechLoadingRing} from './SSpeechLoadingRing'

interface SSpeechVoiceActivityProps {
  readonly state?: VoiceStatus
  readonly onToggle?: () => void
  readonly onCancel?: () => void
}

export const SSpeechVoiceActivity = (props: SSpeechVoiceActivityProps) => {
  const active = () =>
    props.state !== undefined && props.state !== 'idle' && props.state !== 'paused'
  const preparing = () =>
    props.state === 'buffering' || props.state === 'download' || props.state === 'generating'
  const action = () => (preparing() ? props.onCancel : props.onToggle)
  const handleClick = () => action()?.()
  const label = () => {
    if (preparing()) {
      return '음성 생성 취소'
    }
    return active() ? '음성 일시정지' : '음성 재생'
  }
  const icon = () => {
    if (preparing()) {
      return 'm6 6 12 12M18 6 6 18'
    }
    return active() ? 'M8 5v14M16 5v14' : 'm8 5 11 7-11 7V5Z'
  }
  return (
    <Show when={action() !== undefined}>
      <span class="whitespace-nowrap before:companion-voice-joiner">
        <button
          type="button"
          aria-label={label()}
          aria-busy={preparing()}
          aria-description={preparing() ? '음성 준비 중' : undefined}
          title={label()}
          onClick={handleClick}
          class="companion-ui-speech-action"
          classList={{
            'text-ui-accent': active(),
            'text-ui-muted': !active(),
          }}
        >
          <Show when={preparing()}>
            <SSpeechLoadingRing />
          </Show>
          <svg aria-hidden="true" viewBox="0 0 24 24" class="companion-ui-speech-icon">
            <path d={icon()} />
          </svg>
        </button>
      </span>
    </Show>
  )
}
