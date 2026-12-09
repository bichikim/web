import {Show} from 'solid-js'
import {SPublicCues} from './SPublicCues'
import {SRoomLinks} from './SRoomLinks'
import {button, panel, primary} from './styles'
import {type useDuel} from './use-duel'

interface SRoomViewProps {
  readonly game: ReturnType<typeof useDuel>
}

export function SRoomView(props: SRoomViewProps) {
  return (
    <aside class={`${panel} space-y-3 p-4 sm:p-5`} aria-label="대결 보기">
      <h2 class="m-0 text-lg font-semibold">
        {props.game.spectator() ? '관전 중' : '내 시점 보기'}
      </h2>
      <Show when={!props.game.room()?.joined}>
        <p class="m-0 text-sm text-[#c2cdd0]" role="status">
          플레이어 참가 대기 중
        </p>
      </Show>
      <SPublicCues
        duel={props.game.duel()}
        side={props.game.side()}
        spectator={props.game.spectator()}
      />
      <Show when={props.game.seat()}>
        {(seat) => (
          <div class="space-y-3">
            <Show when={props.game.phase() !== null || seat().side === 'wizard'}>
              <button
                type="button"
                class={primary}
                disabled={props.game.busy() || !props.game.online()}
                onClick={() => props.game.takeBrowserControl()}
              >
                조작 이어받기
              </button>
            </Show>
            <SRoomLinks seat={seat()} />
          </div>
        )}
      </Show>
      <Show when={props.game.error()}>
        <p class="m-0 text-sm text-[#ffd3ba]" role="alert">
          {props.game.error()}
        </p>
      </Show>
      <button type="button" class={button} onClick={() => props.game.leaveRoom()}>
        {props.game.spectator() ? '관전 나가기' : '방 나가기'}
      </button>
    </aside>
  )
}
