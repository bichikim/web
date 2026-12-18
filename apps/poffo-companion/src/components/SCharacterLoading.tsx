import {Show} from 'solid-js'
import type {PlayerViewCamera} from '@winter-love/puppet/player'

interface SCharacterLoadingProps {
  readonly camera?: PlayerViewCamera
  readonly silhouette?: string
}

export const SCharacterLoading = (props: SCharacterLoadingProps) => (
  <div
    role="status"
    aria-label="캐릭터 불러오는 중"
    class="pointer-events-none absolute inset-0 grid place-items-center"
  >
    <span class="sr-only">캐릭터 불러오는 중</span>
    <Show
      when={props.silhouette}
      fallback={
        <span aria-hidden="true" class="flex animate-pulse gap-1.5 motion-reduce:animate-none">
          <span class="size-1.5 rounded-full bg-stage-text/45" />
          <span class="size-1.5 rounded-full bg-stage-text/45" />
          <span class="size-1.5 rounded-full bg-stage-text/45" />
        </span>
      }
    >
      {(silhouette) => (
        <span
          aria-hidden="true"
          data-character-loading-mask
          class="size-full animate-pulse bg-stage-text/24 motion-reduce:animate-none
            [mask-image:var(--character-mask)] [mask-size:contain] [mask-position:center]
            [mask-repeat:no-repeat] [transform:translate(var(--mask-x),var(--mask-y))_scale(var(--mask-zoom))]"
          style={{
            '--character-mask': `url("${silhouette()}")`,
            '--mask-x': `${props.camera?.x ?? 0}px`,
            '--mask-y': `${props.camera?.y ?? 0}px`,
            '--mask-zoom': props.camera?.zoom ?? 1,
          }}
        />
      )}
    </Show>
  </div>
)
