import {For, Show} from 'solid-js'
import {SAgentShare} from './SAgentShare'
import {SRoomEntrance} from './SRoomEntrance'
import {SRoomLinks} from './SRoomLinks'
import {button, panel, primary, smallLabel} from './styles'
import {type useDuel} from './use-duel'

type Game = ReturnType<typeof useDuel>
const arena = new URL('../../assets/arena.webp', import.meta.url).href

interface SLobbyProps {
  readonly game: Pick<
    Game,
    | 'busy'
    | 'canControl'
    | 'code'
    | 'error'
    | 'handoffPending'
    | 'leaveRoom'
    | 'online'
    | 'playerPending'
    | 'recentSeats'
    | 'rejoin'
    | 'roomAction'
    | 'seat'
    | 'setCode'
    | 'startPractice'
    | 'takeBrowserControl'
    | 'waitingSeat'
  >
}

export function SLobby(props: SLobbyProps) {
  const code = () => props.game.seat()?.code ?? props.game.code()
  const reconnectable = () =>
    props.game.recentSeats().filter((ticket) => !props.game.waitingSeat() || ticket.code === code())

  return (
    <section class={`${panel} overflow-hidden`} aria-labelledby="lobby-title">
      <header class="flex flex-wrap items-center gap-3 border-0 border-b border-solid border-[#30383e] px-5 py-4">
        <span aria-hidden="true" class="text-lg text-[#aeead7]">
          ◇
        </span>
        <strong class="text-xl tracking-wide">CASTLINE</strong>
        <span class="rounded-md bg-[#242e36] px-2 py-1 text-xs text-[#d2dbde]">
          대기실<Show when={props.game.seat() || props.game.waitingSeat()}> · {code()}</Show>
        </span>
      </header>
      <div class="grid gap-5 p-4 md:grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)] md:p-5">
        <img
          src={arena}
          alt="두 마법사가 마주 선 결투 전장"
          class="block aspect-[16/9] w-full rounded-lg object-cover"
        />
        <div class="space-y-4">
          <h1 id="lobby-title" class="m-0 text-2xl">
            친선 결투 입장
          </h1>
          <Show when={props.game.seat()}>
            {(seat) => (
              <div class="space-y-3">
                <SRoomLinks seat={seat()} invite={seat().side === 'wizard'} />
                <Show when={seat().side === 'wizard'}>
                  <SAgentShare share={{mode: 'invite', seat: seat()}} />
                </Show>
                <Show when={props.game.online() && !props.game.canControl()}>
                  <button
                    type="button"
                    class={primary}
                    disabled={props.game.busy()}
                    onClick={() => props.game.takeBrowserControl()}
                  >
                    조작 이어받기
                  </button>
                </Show>
                <Show when={props.game.canControl()}>
                  <SAgentShare share={{mode: 'handoff', seat: seat()}} />
                </Show>
              </div>
            )}
          </Show>
          <Show when={props.game.seat()} fallback={<SRoomEntrance game={props.game} />}>
            <p class="m-0 text-sm text-[#b5c4c7]" role="status">
              {props.game.online() ? '상대의 참가를 기다리는 중' : '서버 연결 중'}
            </p>
          </Show>
          <Show
            when={
              !props.game.seat() &&
              !props.game.handoffPending() &&
              !props.game.playerPending() &&
              reconnectable().length
            }
          >
            <section aria-label="최근 대결" class="space-y-2">
              <p class={`${smallLabel} m-0`}>최근 대결 이어하기</p>
              <div class="flex flex-wrap gap-2">
                <For each={reconnectable()}>
                  {(ticket) => (
                    <button
                      type="button"
                      class={button}
                      disabled={props.game.busy()}
                      onClick={() => props.game.rejoin(ticket)}
                    >
                      {ticket.code} · {ticket.side === 'wizard' ? '청록' : '주황'} 자리로 복귀
                    </button>
                  )}
                </For>
              </div>
            </section>
          </Show>
          <Show when={props.game.seat() || props.game.waitingSeat()}>
            <button
              type="button"
              class={button}
              disabled={props.game.busy()}
              onClick={() => props.game.leaveRoom()}
            >
              대기실로
            </button>
          </Show>
          <Show when={!props.game.seat() && !props.game.waitingSeat()}>
            <div class="flex flex-wrap gap-2">
              <button
                id="create-room"
                type="button"
                class={button}
                disabled={props.game.busy()}
                onClick={() => props.game.roomAction('create')}
              >
                대결방 만들기
              </button>
              <button
                id="practice"
                type="button"
                class={button}
                onClick={() => props.game.startPractice()}
              >
                로컬 연습
              </button>
            </div>
          </Show>
          <Show when={props.game.error()}>
            <p class="m-0 text-sm text-[#ffd3ba]" role="alert">
              {props.game.error()}
            </p>
          </Show>
        </div>
      </div>
    </section>
  )
}
