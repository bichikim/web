import {createEffect, createMemo, createSignal, For, Show, untrack} from 'solid-js'
import {facilityDisplayName, facilityStatus} from '../game/facilities'
import {siteBuildings, stationId, stationName} from '../game/orbital-station'
import type {Planet} from '../game/types'
import {STATION_ANGLE} from '../rendering/station-model'
import {createStationPreview} from '../rendering/station-preview'
import {themePalette} from '../theme/theme'
import {useChartApplication} from '../use-chart-application'
import {type PreviewAngle, usePreviewOrbit} from '../use-preview-orbit'
import {usePreviewTheme} from '../use-preview-theme'

interface SStationPreviewProps {
  readonly host: Planet
  readonly seed: number
  readonly facility?: string
  readonly savedAngle?: (id: string) => PreviewAngle | undefined
  readonly onAngleChange?: (id: string, angle: PreviewAngle) => void
  readonly onFacilitySelect?: (id: string) => void
}

export const SStationPreview = (props: SStationPreviewProps) => {
  const id = () => stationId(props.host.id)
  const facilities = createMemo(() => siteBuildings(props.host, id()))
  const moduleCount = createMemo(() => facilities().length)
  const [element, setElement] = createSignal<HTMLDivElement>()
  const [size, setSize] = createSignal({height: 0, width: 0})
  const [model, setModel] = createSignal<ReturnType<typeof createStationPreview>>()
  const [failed, setFailed] = createSignal(false)
  const orbit = usePreviewOrbit(() => true, {
    initial: STATION_ANGLE,
    onAngleChange: (angle) => props.onAngleChange?.(id(), angle),
  })
  createEffect(id, (station) => {
    orbit.reset(untrack(() => props.savedAngle?.(station)) ?? STATION_ANGLE)
  })
  const {application, error} = useChartApplication({
    element,
    onResize: () => {
      const host = element()
      if (host !== undefined) {
        setSize({height: host.clientHeight, width: host.clientWidth})
      }
    },
  })
  createEffect(
    () => [application(), props.seed, moduleCount()] as const,
    ([app, seed, count]) => {
      if (app === undefined) {
        return
      }
      const next = createStationPreview(seed, count, untrack(themePalette))
      setFailed(false)
      app.stage.addChild(next.scene)
      setModel(next)
      return next.destroy
    },
  )
  createEffect(
    () => [application(), model(), size(), failed(), orbit.angle()] as const,
    ([app, preview, {width, height}, unavailable, {pitch, yaw}]) => {
      if (app === undefined || preview === undefined || width <= 0 || height <= 0 || unavailable) {
        return
      }
      if (app.screen.width !== width || app.screen.height !== height) {
        app.renderer.resize(width, height)
      }
      preview.aim(width, height, pitch, yaw)
      try {
        app.render()
      } catch {
        setFailed(true)
      }
    },
  )
  usePreviewTheme({
    application,
    onRenderError: () => setFailed(true),
    palette: themePalette,
    preview: model,
  })
  return (
    <div class="h-full overflow-y-auto">
      <div class="relative bg-ink">
        <div
          ref={setElement}
          role="group"
          aria-label={stationName(props.host)}
          tabindex={0}
          class={[
            [
              'h-[clamp(15rem,48dvh,29rem)] w-full touch-none select-none',
              'focus-visible:outline focus-visible:outline-signal [&>canvas]:block [&>canvas]:max-w-full',
            ].join(' '),
            {'cursor-grab': !orbit.dragging(), 'cursor-grabbing': orbit.dragging()},
          ]}
          onKeyDown={orbit.onKeyDown}
          onLostPointerCapture={orbit.onLostPointerCapture}
          onPointerCancel={orbit.onPointerCancel}
          onPointerDown={orbit.onPointerDown}
          onPointerMove={orbit.onPointerMove}
          onPointerUp={orbit.onPointerUp}
        />
        <Show when={error() || failed()}>
          <p class="absolute inset-x-4 top-2 text-xs text-error">지도 렌더링 오류</p>
        </Show>
      </div>
      <section aria-label="설비" class="mx-auto grid max-w-xl gap-3 px-4 py-6 sm:px-6">
        <h2 class="m-0 border-b border-line pb-3 text-base text-paper">
          {stationName(props.host)}
        </h2>
        <For each={facilities()}>
          {(building) => (
            <button
              type="button"
              class="s-choice flex items-center justify-between gap-3 px-3 py-2 text-left text-sm"
              aria-pressed={building.id === props.facility ? 'true' : 'false'}
              onClick={() => props.onFacilitySelect?.(building.id)}
            >
              <span>{facilityDisplayName(building)}</span>
              <span class="shrink-0 text-xs text-muted">
                Lv{building.level} · {facilityStatus(props.host, building)}
              </span>
            </button>
          )}
        </For>
      </section>
    </div>
  )
}
