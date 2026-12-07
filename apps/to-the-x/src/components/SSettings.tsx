import {GALAXY_SHAPES} from '../game/types'
import {createMemo, createSignal, Show} from 'solid-js'
import type {GameController} from '../use-game'
import {SJournal} from './SJournal'
import {SDevelopmentSpeed} from './SDevelopmentSpeed'
import {SJourneyPace} from './SJourneyPace'
export interface SSettingsProps {
  readonly game: GameController
}
export const SSettings = (props: SSettingsProps) => {
  const world = createMemo(() => {
    const state = props.game.state()
    if (state === null) {
      return ''
    }
    const shape = state.galaxy === 'legacy' ? '이전 성도' : GALAXY_SHAPES[state.galaxy]
    return `${shape} · 시드 ${state.seed}`
  })
  const [menu, setMenu] = createSignal<HTMLDialogElement>()
  const exportSave = () => {
    const current = props.game.state()
    const saved = props.game.exportSave()
    if (current === null || saved === undefined) {
      return
    }
    const url = URL.createObjectURL(new Blob([saved], {type: 'application/json'}))
    const link = document.createElement('a')
    link.href = url
    link.download = `to-the-x-month-${current.turn}.json`
    link.click()
    URL.revokeObjectURL(url)
  }
  const importSave = async (
    event: Event & {
      currentTarget: HTMLInputElement
    },
  ) => {
    const file = event.currentTarget.files?.[0]
    if (file === undefined) {
      return
    }
    try {
      await props.game.restore(await file.text())
      menu()?.close()
    } catch {
      props.game.setNotice('저장 파일을 읽을 수 없습니다.')
    }
  }
  const handleNewGame = () => {
    menu()?.close()
    props.game.reset()
  }
  const handleSave = () => {
    props.game.save()
    menu()?.close()
  }
  const handleLoad = () => {
    props.game.load()
    menu()?.close()
  }
  return (
    <>
      <button type="button" class="s-nav-action" onClick={() => menu()?.showModal()}>
        설정
      </button>
      <dialog ref={setMenu} class="s-dialog" aria-label="기록과 설정">
        <div class="mb-3 flex items-center justify-between">
          <h2 class="m-0 text-lg font-normal">기록과 설정</h2>
          <button class="s-button min-h-8" onClick={() => menu()?.close()} aria-label="설정 닫기">
            ×
          </button>
        </div>
        <p class="mb-4 text-xs text-muted">{world()}</p>
        <Show when={props.game.clock()?.dayMinutes}>
          {(dayMinutes) => (
            <div class="mb-4">
              <SJourneyPace
                value={dayMinutes()}
                disabled={props.game.busy()}
                onChange={props.game.setDayMinutes}
              />
            </div>
          )}
        </Show>
        <Show when={import.meta.env.DEV}>
          <div class="mb-4">
            <SDevelopmentSpeed
              checked={props.game.clock()?.developmentSpeed}
              disabled={props.game.busy()}
              onChange={props.game.setDevelopmentSpeed}
            />
          </div>
        </Show>
        <div class="grid grid-cols-2 gap-3">
          <Show when={import.meta.env.DEV}>
            <button class="s-button" onClick={handleSave}>
              수동 저장
            </button>
            <button class="s-button" onClick={handleLoad}>
              수동 저장 불러오기
            </button>
          </Show>
          <button class="s-button" onClick={exportSave}>
            저장 내보내기
          </button>
          <Show when={import.meta.env.DEV}>
            <label class="s-button">
              저장 가져오기
              <input
                type="file"
                class="sr-only"
                accept="application/json,.json"
                onChange={importSave}
              />
            </label>
          </Show>
        </div>
        <div class="mt-3 flex items-center gap-1">
          <Show when={props.game.state()}>
            {(actual) => (
              <SJournal
                actual={actual()}
                planned={props.game.projected() ?? actual()}
                onOpen={() => menu()?.close()}
              />
            )}
          </Show>
        </div>
        <button class="s-button mt-3 text-amber" onClick={handleNewGame}>
          새 여정 설정
        </button>
      </dialog>
    </>
  )
}
