import {createEffect, createSignal, Show, untrack} from 'solid-js'
import type {GameState, Planet} from '../game/types'
import {createColonyScene} from '../rendering/colony-scene'
import {themePalette} from '../theme/theme'
import {useChartApplication} from '../use-chart-application'
import {type PreviewAngle, usePreviewOrbit} from '../use-preview-orbit'
import {usePreviewTheme} from '../use-preview-theme'
import type {ProjectedColonyPlots} from '../rendering/project-colony-plots'
import {SColonyPlots} from './SColonyPlots'

interface SColonyPreviewProps {
  readonly planet: Planet
  readonly state: GameState
  readonly facility?: string
  readonly facilityToLocate?: string
  readonly savedAngle?: (id: string) => PreviewAngle | undefined
  readonly onAngleChange?: (id: string, angle: PreviewAngle) => void
  readonly onColonyOverview?: () => void
  readonly onFacilitySelect?: (id: string) => void
}

const SColonyPreview = (props: SColonyPreviewProps) => {
  const [element, setElement] = createSignal<HTMLDivElement>()
  const [size, setSize] = createSignal({height: 0, width: 0})
  const [model, setModel] = createSignal<ReturnType<typeof createColonyScene>>()
  const [plots, setPlots] = createSignal<ProjectedColonyPlots>()
  let framedPlanet: string | undefined
  const orbit = usePreviewOrbit(() => true, {
    onAngleChange: (angle) => {
      if (framedPlanet !== undefined) {
        props.onAngleChange?.(framedPlanet, angle)
      }
    },
    onTap: () => props.onColonyOverview?.(),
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
    () => [application(), props.planet, props.state] as const,
    ([app, planet, state]) => {
      if (app === undefined) {
        return
      }
      const next = createColonyScene(planet, state, untrack(themePalette))
      if (framedPlanet !== planet.id) {
        framedPlanet = planet.id
        orbit.reset(untrack(() => props.savedAngle?.(planet.id)) ?? next.framing)
      }
      app.stage.addChild(next.scene)
      setModel(next)
      return next.destroy
    },
  )
  createEffect(
    () => [application(), model(), size(), orbit.angle()] as const,
    ([app, rendered, {width, height}, {pitch, yaw}]) => {
      if (app === undefined || rendered === undefined || width <= 0 || height <= 0) {
        return
      }
      if (app.screen.width !== width || app.screen.height !== height) {
        app.renderer.resize(width, height)
      }
      rendered.resize(width, height)
      rendered.aim(pitch, yaw)
      app.render()
      setPlots(rendered.project())
    },
  )
  createEffect(
    () => [props.facilityToLocate, model()] as const,
    ([id, rendered]) => {
      if (id !== undefined && untrack(plots)?.facilities.get(id)?.marker === undefined) {
        const target = rendered?.facilityFraming(id)
        if (target !== undefined) {
          orbit.focus(target)
        }
      }
    },
  )
  usePreviewTheme({application, palette: themePalette, preview: model})
  return (
    <div class="relative h-full w-full bg-ink">
      <div
        ref={setElement}
        class={[
          'h-full w-full touch-none select-none focus-visible:outline focus-visible:outline-signal [&>canvas]:block',
          {'cursor-grab': !orbit.dragging(), 'cursor-grabbing': orbit.dragging()},
        ]}
        role="img"
        aria-label={props.planet.colony ? '식민지' : '행성'}
        tabindex={0}
        onKeyDown={orbit.onKeyDown}
        onLostPointerCapture={orbit.onLostPointerCapture}
        onPointerCancel={orbit.onPointerCancel}
        onPointerDown={orbit.onPointerDown}
        onPointerMove={orbit.onPointerMove}
        onPointerUp={orbit.onPointerUp}
      />
      <Show when={props.planet.colony && plots()}>
        {(visible) => (
          <SColonyPlots
            buildings={props.planet.buildings}
            height={size().height}
            plots={visible()}
            width={size().width}
            selected={props.facility}
            onSelect={props.onFacilitySelect}
          />
        )}
      </Show>
      <Show when={error()}>
        <p class="absolute inset-x-6 top-6 text-sm text-error">{error()}</p>
      </Show>
    </div>
  )
}

export default SColonyPreview
