import {For, Show} from 'solid-js'
import {sideName} from '../duel/board'
import {PHASE_NAMES} from '../duel/catalog'
import {type Side} from '../duel/types'
import {type ReplaySummary, type RoomTicket} from '../network/protocol'
import {SAgentShare} from './SAgentShare'
import {SPublicCues} from './SPublicCues'
import {button, field, panel, primary, smallLabel} from './styles'
import {type useReplay} from './use-replay'

interface SReplayProps {
  readonly replay: ReturnType<typeof useReplay>
  readonly seat: RoomTicket | null
  readonly side: Side
  readonly stageReady: boolean
}

const matchLabel = ({id, turn, winner}: ReplaySummary): string =>
  `${id}회차 · ${turn}턴 · ${winner === 'draw' ? '무승부' : `${sideName(winner)} 승리`}`

export function SReplay(props: SReplayProps) {
  const replay = () => props.replay
  const atEnd = () => replay().position() === replay().frames().length
  const playing = () => replay().playing()
  return (
    <section class={`${panel} space-y-4 p-4 sm:p-5`} aria-labelledby="replay-title">
      <h2 id="replay-title" class="m-0 text-lg font-semibold">
        대결 기록
      </h2>
      <div>
        <label for="replay-match" class={smallLabel}>
          다시 볼 경기
        </label>
        <select
          id="replay-match"
          class={`${field} mt-1 block w-full`}
          value={replay().recording()?.match.id}
          disabled={replay().loading()}
          onChange={(event) => replay().open(Number(event.currentTarget.value))}
        >
          <For each={replay().archive()}>
            {(match) => <option value={match.id}>{matchLabel(match)}</option>}
          </For>
        </select>
      </div>
      <div>
        <label for="replay-position" class={smallLabel}>
          재생 단계
        </label>
        <select
          id="replay-position"
          class={`${field} mt-1 block w-full`}
          value={replay().position()}
          disabled={replay().loading()}
          onChange={(event) => replay().seek(Number(event.currentTarget.value))}
        >
          <option value={0}>경기 시작</option>
          <For each={replay().frames()}>
            {(frame, index) => (
              <option value={index() + 1}>
                {frame.turn}턴 · {PHASE_NAMES[frame.phase]} 결과
              </option>
            )}
          </For>
        </select>
      </div>
      <div class="flex flex-wrap gap-2" aria-label="다시보기 재생 제어">
        <button
          type="button"
          class={primary}
          disabled={!props.stageReady || replay().loading()}
          onClick={() => (playing() ? replay().pause() : replay().play(true))}
        >
          {playing() ? '일시정지' : atEnd() ? '처음부터 재생' : '재생'}
        </button>
        <button
          type="button"
          class={button}
          disabled={replay().position() === 0 || replay().loading()}
          onClick={() => replay().seek(replay().position() - 1)}
        >
          이전 단계
        </button>
        <button
          type="button"
          class={button}
          disabled={atEnd() || playing() || replay().loading()}
          onClick={() => replay().play(false)}
        >
          다음 단계
        </button>
      </div>
      <Show when={replay().error()}>
        {(message) => (
          <p role="alert" class="m-0 text-sm text-[#ffd3ba]">
            {message()}
          </p>
        )}
      </Show>
      <SPublicCues duel={replay().duel()} side={props.side} />
      <Show when={props.seat}>
        {(seat) => (
          <Show when={replay().recording()?.match.id} keyed>
            {(id) => <SAgentShare share={{id, mode: 'replay', seat: seat()}} />}
          </Show>
        )}
      </Show>
    </section>
  )
}
