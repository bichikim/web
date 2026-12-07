import {Show} from 'solid-js'
import {button, field, primary, smallLabel} from './styles'
import {type useDuel} from './use-duel'

interface SRoomEntranceProps {
  readonly game: Pick<
    ReturnType<typeof useDuel>,
    'busy' | 'code' | 'handoffPending' | 'playerPending' | 'roomAction' | 'setCode'
  >
}

export function SRoomEntrance(props: SRoomEntranceProps) {
  function handleWatch(event: SubmitEvent): void {
    event.preventDefault()
    props.game.roomAction('watch')
  }

  return (
    <Show
      when={props.game.handoffPending() || props.game.playerPending()}
      fallback={
        <form class="space-y-2" onSubmit={handleWatch}>
          <label class={smallLabel} for="invite-code">
            방 코드
          </label>
          <div class="flex flex-wrap gap-2">
            <input
              id="invite-code"
              class={`${field} w-24 font-mono uppercase`}
              maxlength={6}
              value={props.game.code()}
              onInput={(event) => props.game.setCode(event.currentTarget.value.toUpperCase())}
              placeholder="6자리"
              autocomplete="off"
              autocapitalize="characters"
            />
            <button type="submit" class={button} disabled={props.game.busy()}>
              관전하기
            </button>
          </div>
          <p class="m-0 text-xs text-[#b5c4c7]">참전하려면 받은 초대 링크를 여세요.</p>
        </form>
      }
    >
      <button
        id="resume-room"
        type="button"
        class={primary}
        disabled={props.game.busy()}
        onClick={() => props.game.roomAction('join')}
      >
        {props.game.playerPending() ? '내 자리 열기' : '내 자리 이어서 플레이'}
      </button>
    </Show>
  )
}
