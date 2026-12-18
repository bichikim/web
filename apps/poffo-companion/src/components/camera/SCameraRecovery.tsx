interface SCameraRecoveryProps {
  readonly message: string
  readonly action: string
  readonly onRecover: () => void
}

export const SCameraRecovery = (props: SCameraRecoveryProps) => (
  <div
    class="flex flex-wrap items-center justify-between gap-x-2 rounded-xl border border-solid
      border-ui-line bg-ui-panel px-3 py-1.5 text-ui-text shadow-sm"
  >
    <p role="alert" class="m-0 text-xs">
      {props.message}
    </p>
    <button
      type="button"
      class="companion-button min-h-9 px-2 py-1 text-xs text-ui-accent hover:bg-ui-hover"
      onClick={() => props.onRecover()}
    >
      {props.action}
    </button>
  </div>
)
