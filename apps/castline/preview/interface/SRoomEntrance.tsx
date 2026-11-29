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
  function handleJoin(event: SubmitEvent): void {
    event.preventDefault()
    props.game.roomAction('join')
  }

  return (
    <Show
      when={props.game.handoffPending() || props.game.playerPending()}
      fallback={
        <form class="space-y-2" onSubmit={handleJoin}>
          <label class={smallLabel} for="invite-code">
            초대 코드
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
            <button id="join-room" type="submit" class={primary} disabled={props.game.busy()}>
              대결방 참가
            </button>
            <button
              type="button"
              class={button}
              disabled={props.game.busy()}
              onClick={() => props.game.roomAction('watch')}
            >
              관전하기
            </button>
          </div>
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
