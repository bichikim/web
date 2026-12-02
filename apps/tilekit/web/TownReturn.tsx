interface TownReturnProps {
  readonly running: boolean
  readonly hasUnsavedChanges: () => boolean
  readonly onPauseGamepad: (paused: boolean) => void
  readonly onReturnToTitle: () => void
}

export function TownReturn(props: TownReturnProps) {
  let dialog: HTMLDialogElement | undefined
  const requestTitle = () => {
    let needsConfirmation = true
    try {
      needsConfirmation = props.hasUnsavedChanges()
    } catch (error) {
      console.error(error)
    }
    if (!needsConfirmation) {
      props.onReturnToTitle()
      return
    }
    if (dialog !== undefined) {
      dialog.showModal()
      props.onPauseGamepad(true)
    }
  }
  const setDialog = (element: HTMLDialogElement) => {
    dialog = element
  }

  return (
    <>
      <button
        type="button"
        class="mt-3 min-h-10 cursor-pointer rounded-md border border-solid border-[#53675c]
          bg-[#263b31] px-3 text-[#fff7e6] hover:bg-[#344a3b] disabled:cursor-default disabled:opacity-60"
        disabled={!props.running}
        aria-haspopup="dialog"
        aria-controls="return-title-dialog"
        onClick={requestTitle}
      >
        첫 화면으로
      </button>
      <dialog
        ref={setDialog}
        id="return-title-dialog"
        aria-labelledby="return-title-heading"
        aria-describedby="return-title-description"
        class="box-border w-[min(24rem,calc(100%-2rem))] rounded-xl border border-solid border-[#53675c]
          bg-[#172820] p-5 text-[#fff7e6] shadow-xl [&::backdrop]:bg-[#101e19]/65"
        onClose={() => props.onPauseGamepad(false)}
      >
        <h2 id="return-title-heading" class="m-0 text-lg font-semibold">
          첫 화면으로 돌아갈까요?
        </h2>
        <p id="return-title-description" class="m-0 mt-2 text-sm leading-relaxed text-[#d6dece]">
          저장하지 않은 변경은 사라져요.
        </p>
        <form method="dialog" class="mt-5 flex flex-wrap justify-end gap-2">
          <button
            type="submit"
            autofocus
            class="min-h-11 cursor-pointer rounded-md border border-solid border-[#53675c]
              bg-[#263b31] px-3 text-[#fff7e6] hover:bg-[#344a3b]"
          >
            계속 플레이
          </button>
          <button
            type="button"
            disabled={!props.running}
            class="min-h-11 cursor-pointer rounded-md border-0 bg-[#ffdd9a] px-3 font-semibold
              text-[#172820] hover:bg-[#ffecbd] disabled:cursor-default disabled:opacity-60"
            onClick={() => props.onReturnToTitle()}
          >
            저장 없이 돌아가기
          </button>
        </form>
      </dialog>
    </>
  )
}
