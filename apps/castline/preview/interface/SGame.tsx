import {createSignal, For, Show} from 'solid-js'
import {PHASES} from '../duel/types'
import {type DuelStage} from '../presentation/types'
import {createTacticWorker} from '../tactics/create-tactic-worker'
import {SArena} from './SArena'
import {SLobby} from './SLobby'
import {SReplay} from './SReplay'
import {SRoomView} from './SRoomView'
import {SSituation} from './SSituation'
import {STactics} from './STactics'
import {button, panel} from './styles'
import {useDuel} from './use-duel'

const stepNames = {followUp: '후속', main: '메인', react: '찰나'}

export function SGame() {
  const [stage, setStage] = createSignal<DuelStage | null>(null)
  const game = useDuel({executor: createTacticWorker(), stage})
  const view = {...game, duel: game.replay.duel}
  const phase = () =>
    game.replay.active() ? (game.replay.current()?.phase ?? 'main') : game.phase()
  const history = () => (game.replay.active() ? game.replay.history() : game.history())
  return (
    <main class="mx-auto max-w-[1540px] px-4 pb-8 pt-4 sm:px-7 sm:pt-6">
      <Show when={game.playing()} fallback={<SLobby game={game} />}>
        <header
          class={`${panel} mb-4 flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3`}
          aria-label="현재 턴"
        >
          <h1 class="m-0 text-lg font-bold tabular-nums">
            <Show when={game.replay.active()}>대결 다시보기 · </Show>
            {game.replay.current()?.turn ?? view.duel().turn}턴
          </h1>
          <ol class="m-0 flex list-none flex-wrap items-center gap-1.5 p-0" aria-label="시전 단계">
            <For each={PHASES}>
              {(step, index) => (
                <li
                  class="flex items-center gap-1.5"
                  aria-current={phase() === step ? 'step' : undefined}
                >
                  <Show when={index() > 0}>
                    <span aria-hidden="true" class="text-[#74878d]">
                      ›
                    </span>
                  </Show>
                  <strong
                    class={[
                      'rounded-md border border-solid px-3 py-1 text-xs',
                      phase() === step
                        ? 'bg-[#28433c] text-[#c9f8e8] border-[#517c6f]'
                        : 'text-[#bdc8ca] border-[#354248]',
                    ]}
                  >
                    {stepNames[step]}
                  </strong>
                </li>
              )}
            </For>
          </ol>
          <div class="ml-auto flex items-center gap-2">
            <Show when={game.busy() && !game.replay.active()}>
              <span class="text-xs text-[#b8c8cc]" role="status">
                판정 중
              </span>
            </Show>
            <Show when={game.room()?.hasReplay}>
              <button
                type="button"
                class={button}
                disabled={game.replay.loading()}
                onClick={() => (game.replay.active() ? game.replay.close() : game.replay.open())}
              >
                {game.replay.active() ? '현재 대결로' : '대결 다시보기'}
              </button>
            </Show>
          </div>
          <Show when={!game.replay.active() && game.replay.error()}>
            <p role="alert" class="m-0 w-full text-sm text-[#ffd3ba]">
              {game.replay.error()}
            </p>
          </Show>
        </header>
        <div class="grid items-start gap-4 md:grid-cols-[2.225fr_1fr]">
          <div class="min-w-0 md:col-start-1 md:row-start-1">
            <SArena game={view} onStage={setStage} />
          </div>
          <div class="min-w-0 md:col-start-2 md:row-span-2 md:row-start-1">
            <Show
              when={game.replay.active()}
              fallback={
                <Show when={game.canControl()} fallback={<SRoomView game={game} />}>
                  <STactics game={game} />
                </Show>
              }
            >
              <SReplay
                replay={game.replay}
                seat={game.seat()}
                side={game.side()}
                stageReady={stage() !== null}
              />
            </Show>
          </div>
          <div class="min-w-0 md:col-start-1 md:row-start-2">
            <SSituation
              duel={view.duel()}
              side={game.side()}
              history={history()}
              spectator={game.spectator()}
            />
          </div>
        </div>
      </Show>
    </main>
  )
}
