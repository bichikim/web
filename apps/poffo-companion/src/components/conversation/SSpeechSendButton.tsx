interface SSpeechSendButtonProps {
  readonly disabled?: boolean
}
export const SSpeechSendButton = (props: SSpeechSendButtonProps) => (
  <button
    type="submit"
    aria-label={'보내기'}
    title={'보내기'}
    class="companion-composer-button companion-primary-action
    focus-visible:outline-offset-2
    disabled:cursor-default disabled:bg-ui-disabled disabled:text-ui-disabled-text"
    disabled={props.disabled}
  >
    <svg aria-hidden="true" viewBox="0 0 24 24" class="h-4 w-4 fill-none stroke-current stroke-2">
      <path d="m5 12 7-7 7 7M12 5v14" class="[stroke-linecap:round] [stroke-linejoin:round]" />
    </svg>
  </button>
)
