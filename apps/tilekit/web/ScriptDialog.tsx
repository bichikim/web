interface ScriptDialogProps {
  readonly path: string
  readonly source: string | null
}

export function ScriptDialog(props: ScriptDialogProps) {
  return (
    <dialog
      id="script-dialog"
      class="fixed bottom-auto right-auto left-[50vw] top-[50dvh] m-0 box-border max-w-[calc(100vw-2rem)]
        max-h-[calc(100dvh-2rem)] [translate:-50%_-50%]"
      aria-labelledby="script-title"
      closedby="any"
    >
      <h2 id="script-title">Luau 코드</h2>
      <p id="script-path">{props.path}</p>
      <form method="dialog">
        <button type="submit" autofocus>
          닫기
        </button>
      </form>
      <pre
        class="max-h-[60dvh] overflow-auto leading-relaxed"
        tabindex="0"
        role="region"
        aria-label="Luau 소스 코드"
      >
        <code id="script-source">{props.source}</code>
      </pre>
    </dialog>
  )
}
