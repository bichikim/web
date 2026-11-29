import {Show} from 'solid-js'
import {otherSide} from '../duel/board'
import {BASE_SCRIPT_LIMIT, PHASE_NAMES, SCRIPT_LIMIT} from '../duel/catalog'
import {scriptLength} from '../tactics/source'
import {SAgentShare} from './SAgentShare'
import {SBaseTactics} from './SBaseTactics'
import {SPublicCues} from './SPublicCues'
import {SRoomLinks} from './SRoomLinks'
import {SSpellBook} from './SSpellBook'
import {button, field, panel, primary, smallLabel} from './styles'
import {type useDuel} from './use-duel'

type Game = ReturnType<typeof useDuel>
interface STacticsProps {
  readonly game: Pick<
    Game,
    | 'base'
    | 'busy'
    | 'canAct'
    | 'casting'
    | 'connectionNotice'
    | 'draft'
    | 'duel'
    | 'edit'
    | 'editBase'
    | 'error'
    | 'leaveRoom'
    | 'phase'
    | 'restart'
    | 'room'
    | 'seat'
    | 'side'
    | 'submit'
  >
}

export function STactics(props: STacticsProps) {
  const count = () => scriptLength(props.game.draft())
  const baseTooLong = () => scriptLength(props.game.base()) > BASE_SCRIPT_LIMIT
  const outOfSpace = () => count() > SCRIPT_LIMIT || baseTooLong()
  const phase = () => PHASE_NAMES[props.game.duel().phase]

  function handleKey(event: KeyboardEvent): void {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault()
      if (!event.repeat && !outOfSpace()) {
        props.game.submit()
      }
    }
  }

  return (
    <section class={`${panel} p-4 sm:p-5`} aria-labelledby="tactic-title">
      <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 id="tactic-title" class="m-0 text-lg font-semibold">
          {phase()}
        </h2>
        <span class="rounded bg-[#22303a] px-2 py-1 text-xs text-[#c4d3db]">TypeScript</span>
      </div>
      <Show when={props.game.connectionNotice()}>
        <p class="mb-3 mt-0 rounded-md bg-[#263235] px-3 py-2 text-sm text-[#cff1e9]" role="status">
          {props.game.connectionNotice()}
        </p>
      </Show>
      <SPublicCues duel={props.game.duel()} side={props.game.side()} />
      <Show
        when={props.game.phase()}
        fallback={
          <Show
            when={!props.game.seat() || props.game.side() === 'wizard'}
            fallback={
              <p class="m-0 text-sm text-[#c7d4d4]">방장이 새 결투를 시작할 수 있습니다.</p>
            }
          >
            <button type="button" class={primary} onClick={() => props.game.restart()}>
              다시 결투
            </button>
          </Show>
        }
      >
        <SBaseTactics source={props.game.base()} onEdit={props.game.editBase} />
        <label class={smallLabel} for="tactic">
          단계별 전술 코드
        </label>
        <textarea
          id="tactic"
          rows={7}
          spellcheck={false}
          aria-describedby="tactic-status tactic-count"
          placeholder="비우면 기본 전술 실행"
          disabled={!props.game.canAct() || props.game.casting()}
          onKeyDown={handleKey}
          onInput={(event) => props.game.edit(event.currentTarget.value)}
          class={`${field} mt-1 box-border block w-full resize-y font-mono leading-relaxed disabled:opacity-60`}
          value={props.game.draft()}
        />
        <SSpellBook />
        <div class="mt-4 flex flex-wrap items-center justify-between gap-2">
          <span
            id="tactic-count"
            class={[
              'text-xs tabular-nums',
              count() > SCRIPT_LIMIT ? 'text-[#ffc495]' : 'text-[#aebcbe]',
            ]}
          >
            {count()} / {SCRIPT_LIMIT}자
          </span>
          <div class="flex flex-wrap gap-2">
            <button
              id="skip-order"
              type="button"
              class={button}
              onClick={() => props.game.submit(true)}
              disabled={!props.game.canAct()}
            >
              넘기기
            </button>
            <button
              id="submit-order"
              type="button"
              class={primary}
              onClick={() => props.game.submit()}
              disabled={!props.game.canAct() || outOfSpace() || props.game.casting()}
            >
              주문 확정 <kbd class="ml-1 text-xs font-normal opacity-75">Enter</kbd>
            </button>
          </div>
        </div>
        <div id="tactic-status" class="mt-2 min-h-4 text-xs text-[#bbc7c9]" role="status">
          {props.game.busy()
            ? '연출 재생 중'
            : props.game.casting()
              ? '캐스팅 중 · 찰나는 넘기세요'
              : props.game.room()?.submitted[props.game.side()]
                ? props.game.room()?.connected[otherSide(props.game.side())]
                  ? '상대가 주문을 고르는 중'
                  : '내 주문 제출됨'
                : baseTooLong()
                  ? `기본 전술이 ${BASE_SCRIPT_LIMIT}자를 넘었습니다.`
                  : '주문 여러 개 입력 가능 · Shift+Enter 줄바꿈'}
        </div>
        <Show when={props.game.seat()}>
          {(seat) => (
            <div class="mt-3 border-0 border-t border-solid border-[#30383e] pt-3">
              <SAgentShare share={{mode: 'handoff', seat: seat()}} />
            </div>
          )}
        </Show>
      </Show>
      <Show when={props.game.error()}>
        <p class="mt-2 mb-0 rounded bg-[#352321] px-2.5 py-2 text-sm text-[#ffd3ba]" role="alert">
          {props.game.error()}
        </p>
      </Show>
      <Show when={props.game.seat()}>
        {(seat) => (
          <div class="mt-3 space-y-3">
            <SRoomLinks seat={seat()} />
            <button type="button" class={button} onClick={() => props.game.leaveRoom()}>
              방 나가기
            </button>
          </div>
        )}
      </Show>
    </section>
  )
}
