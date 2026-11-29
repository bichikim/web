import {createSignal, onSettled, Show, untrack} from 'solid-js'
import {otherSide, sideName} from '../duel/board'
import {type Duel} from '../duel/types'
import {type DuelStage} from '../presentation/types'
import {button, panel} from './styles'
import {SFighter} from './SFighter'
import {type useDuel} from './use-duel'
interface ArenaGame extends Pick<
  ReturnType<typeof useDuel>,
  'side' | 'seat' | 'spectator' | 'view' | 'camera' | 'animate' | 'cinema'
> {
  readonly duel: () => Duel
}

interface SArenaProps {
  readonly game: ArenaGame
  readonly onStage: (stage: DuelStage | null) => void
}

export function SArena(props: SArenaProps) {
  let canvas: HTMLCanvasElement | undefined
  const [stageStatus, setStageStatus] = createSignal<'loading' | 'ready' | 'failed'>('loading')
  const winner = () => props.game.duel().winner
  const peer = () => otherSide(props.game.side())
  const enemyName = () =>
    props.game.spectator() ? sideName(peer()) : props.game.seat() ? '상대' : '연습 상대'
  function outcome(result: NonNullable<ReturnType<typeof winner>>): string {
    if (result === 'draw') {
      return '무승부'
    }
    return props.game.spectator()
      ? `${sideName(result)} 승리`
      : result === props.game.side()
        ? '승리'
        : '패배'
  }
  function rememberCanvas(surface: HTMLCanvasElement): void {
    canvas = surface
  }
  onSettled(() => {
    const surface = canvas
    if (!surface) {
      return
    }
    const model = untrack(() => props.game)
    const updateStage = untrack(() => props.onStage)
    let disposed = false
    let stage: DuelStage | null = null
    import('../presentation/stage.mjs')
      .then(({createDuelStage}) => createDuelStage(surface, model.duel()) as Promise<DuelStage>)
      .then((loaded) => {
        if (disposed) {
          loaded.dispose()
        } else {
          stage = loaded
          updateStage(loaded)
          setStageStatus('ready')
        }
      })
      .catch((error: unknown) => {
        if (!disposed) {
          console.error(error)
          setStageStatus('failed')
        }
      })
    return () => {
      disposed = true
      if (stage !== null) {
        updateStage(null)
        stage.dispose()
      }
    }
  })

  return (
    <section class={`${panel} overflow-hidden`} aria-label="결투 전장">
      <div class="flex items-center gap-5 px-4 sm:gap-9 sm:px-5">
        <SFighter
          title={props.game.spectator() ? sideName(props.game.side()) : '나'}
          fighter={props.game.duel().fighters[props.game.side()]}
        />
        <SFighter title={enemyName()} fighter={props.game.duel().fighters[peer()]} />
      </div>
      <div class="relative aspect-[16/10] min-h-44 max-h-[46vh] w-full bg-[#101820] sm:aspect-[16/8]">
        <canvas
          ref={rememberCanvas}
          tabindex={0}
          class="absolute inset-0 block h-full w-full cursor-grab active:cursor-grabbing"
          aria-label="마법 결투 전장. 드래그 또는 방향키로 회전합니다."
        />
        <Show when={stageStatus() !== 'ready'}>
          <p
            class="pointer-events-none absolute inset-x-4 bottom-4 text-center text-sm text-[#c4d5d9]"
            role="status"
          >
            {stageStatus() === 'loading'
              ? '전장 불러오는 중'
              : '3D 전장을 불러오지 못했습니다. 코드와 상황판으로 결투를 진행할 수 있습니다.'}
          </p>
        </Show>
        <Show when={winner()}>
          {(winner) => (
            <div class="pointer-events-none absolute inset-x-3 top-3 flex justify-center">
              <strong
                class={[
                  'rounded-lg border border-solid border-[#789b8f] bg-[#132924] px-5 py-2 text-base',
                  'text-[#b9f2df]',
                ].join(' ')}
              >
                {outcome(winner())}
              </strong>
            </div>
          )}
        </Show>
      </div>
      <div
        class={[
          'flex flex-wrap items-center justify-between gap-2 border-0 border-t border-solid',
          'border-[#30383e] px-4 py-2.5',
        ].join(' ')}
        aria-label="카메라"
      >
        <div class="flex flex-wrap gap-2">
          <button
            type="button"
            class={button}
            aria-pressed={props.game.camera() === 'battle' ? 'true' : 'false'}
            onClick={() => props.game.view('battle')}
          >
            결투 시점
          </button>
          <button
            type="button"
            class={button}
            aria-pressed={props.game.camera() === 'arena' ? 'true' : 'false'}
            onClick={() => props.game.view('arena')}
          >
            전장 전체
          </button>
        </div>
        <label class="flex items-center gap-2 text-sm text-[#cad6d8]">
          <input
            type="checkbox"
            class="accent-[#a4e7ce]"
            checked={props.game.cinema()}
            onChange={(event) => props.game.animate(event.currentTarget.checked)}
          />{' '}
          카메라 연출
        </label>
      </div>
    </section>
  )
}
