import {createEffect, createMemo, Show} from 'solid-js'
import type {PuppetControls} from '@winter-love/poffo-player'
import type {PlayerViewCamera} from '@winter-love/puppet/player'
import {useCharacterView} from '../features/character-view'
import {backdropMotion, type CompanionBackground} from '../features/appearance'
import {SCharacterLoading} from './SCharacterLoading'

const PERCENT = 100

interface SCharacterStageProps {
  readonly background: CompanionBackground
  readonly character: PuppetControls
  readonly characterId: string
  readonly name: string
  readonly error?: string | null
  readonly camera?: PlayerViewCamera
  readonly silhouette?: string
  readonly onCanvas: (canvas: HTMLCanvasElement) => void
  readonly onPositioning: (active: boolean) => void
  readonly onViewCamera: (camera: PlayerViewCamera) => void
}

export const SCharacterStage = (props: SCharacterStageProps) => {
  const view = useCharacterView(
    () => props.character,
    () => props.characterId,
  )
  createEffect(() => props.onPositioning(view.positioning()))
  createEffect(() => {
    const {scale: zoom, x, y} = view.placement()
    props.onViewCamera({relativeTo: 'fit', x, y, zoom})
  })
  const webStage = () => props.character.nativeSurface?.() !== 'android'
  const backdrop = createMemo(() => backdropMotion(props.camera))
  return (
    <section
      aria-label={`${props.name} 캐릭터`}
      class="absolute inset-x-0 bottom-0 top-[env(safe-area-inset-top)] grid touch-none
        place-items-center overflow-hidden"
      onPointerDown={view.handleStart}
      onPointerMove={view.handleMove}
      onPointerUp={view.handleFinish}
      onPointerCancel={view.handleCancel}
      onLostPointerCapture={view.handleLostCapture}
      onTouchStart={view.handleGestureChange}
      onTouchMove={view.handleGestureMove}
      onTouchEnd={view.handleGestureChange}
      onTouchCancel={view.handleGestureChange}
    >
      <Show when={webStage()}>
        <img
          alt=""
          src={props.background.source}
          class="pointer-events-none absolute inset-0 block h-full w-full select-none object-cover
            [object-position:var(--scene-position)_center] [scale:var(--scene-scale)]
            [--scene-tx:clamp(var(--scene-min),var(--scene-x),var(--scene-max))]
            [--scene-ty:clamp(var(--scene-min),var(--scene-y),var(--scene-max))]
            [translate:var(--scene-tx)_var(--scene-ty)]"
          style={{
            '--scene-max': `${backdrop().panLimit * PERCENT}%`,
            '--scene-min': `${-backdrop().panLimit * PERCENT}%`,
            '--scene-position': `${props.background.positionX * PERCENT}%`,
            '--scene-scale': backdrop().scale,
            '--scene-x': `${backdrop().x}px`,
            '--scene-y': `${backdrop().y}px`,
          }}
        />
      </Show>
      <div class="absolute inset-0">
        <Show when={props.character.canvasKey()} keyed>
          {(_key) => (
            <canvas
              ref={(canvas) => props.onCanvas(canvas)}
              class="block h-full w-full touch-none"
              aria-label={props.name}
            />
          )}
        </Show>
      </div>
      <Show when={!props.character.ready()} fallback={null}>
        <Show
          when={props.error}
          fallback={<SCharacterLoading camera={props.camera} silhouette={props.silhouette} />}
        >
          {(error) => (
            <span
              role="status"
              class="pointer-events-none relative px-4 text-center text-sm text-stage-text"
            >
              {error()}
            </span>
          )}
        </Show>
      </Show>
    </section>
  )
}
