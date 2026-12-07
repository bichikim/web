import {type Accessor, createEffect, createSignal, Show, untrack} from 'solid-js'
import type {JSX} from '@solidjs/web'
import type {Application} from 'pixi.js'
import {type MothershipCameraPose, transitionMothershipCamera} from '../rendering/mothership-camera'
import type {MothershipView} from '../rendering/mothership-design'
import {createMothershipPreview} from '../rendering/mothership-preview'
import {themePalette} from '../theme/theme'
import {useChartApplication} from '../use-chart-application'
import {usePreviewOrbit} from '../use-preview-orbit'
import {usePreviewTheme} from '../use-preview-theme'

const INITIAL_YAW = -0.67
const INITIAL_PITCH = 0.27
const TRANSITION_MS = 460

type PreviewModel = ReturnType<typeof createMothershipPreview>

interface PreviewFrame {
  readonly app: Application
  readonly model: PreviewModel
  readonly height: number
  readonly width: number
  readonly pitch: number
  readonly yaw: number
  readonly selected: number | undefined
  readonly view: MothershipView
}

interface SShipPreviewProps {
  /** Names the active camera view. */
  readonly label: string
  /** Changes the camera while keeping the model and canvas mounted. */
  readonly mode: MothershipView
  /** Completed hull rings in the model, counted from stern to bow. */
  readonly sections: number
  /** Marks the ring being inspected, when a section has been selected. */
  readonly selected?: number
  /** Selects a ring picked from the side. */
  readonly onSection: (index: number) => void
  /** Interactive labels and slots aligned to the ring in cutaway mode. */
  readonly children?: JSX.Element
}

const usePreviewMotion = (frame: Accessor<PreviewFrame | undefined>, onFailure: () => void) => {
  const [settled, setSettled] = createSignal(false)
  let previous: PreviewFrame | undefined
  let pose: MothershipCameraPose | undefined
  let moving = false
  createEffect(frame, (input) => {
    if (input === undefined) {
      previous = undefined
      pose = undefined
      moving = false
      setSettled(false)
      return
    }
    const {app, model, height, width, pitch, yaw, selected, view} = input
    const from = previous?.model === model && (previous.view !== view || moving) ? pose : undefined
    previous = input
    const target = model.target({aspect: width / height, pitch, section: selected ?? 0, view, yaw})
    if (app.screen.width !== width || app.screen.height !== height) {
      app.renderer.resize(width, height)
    }
    model.highlight(selected)
    const draw = (shot: MothershipCameraPose) => {
      model.aim(shot)
      pose = shot
      try {
        app.render()
        return true
      } catch {
        onFailure()
        return false
      }
    }
    const finish = () => {
      moving = false
      model.pickSide(view === 'side')
      setSettled(draw(target))
    }
    if (from === undefined || globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      finish()
      return
    }
    moving = true
    setSettled(false)
    model.pickSide(false)
    let started: number | undefined
    let request: number
    const animate = (timestamp: number) => {
      started ??= timestamp
      const progress = (timestamp - started) / TRANSITION_MS
      if (progress >= 1) {
        finish()
      } else if (draw(transitionMothershipCamera(from, target, progress))) {
        request = requestAnimationFrame(animate)
      }
    }
    request = requestAnimationFrame(animate)
    return () => cancelAnimationFrame(request)
  })
  return settled
}

export const SShipPreview = (props: SShipPreviewProps) => {
  const orbiting = () => props.mode === 'orbit'
  const orbit = usePreviewOrbit(orbiting, {initial: {pitch: INITIAL_PITCH, yaw: INITIAL_YAW}})
  const [element, setElement] = createSignal<HTMLDivElement>()
  const [size, setSize] = createSignal({height: 0, width: 0})
  const [preview, setPreview] = createSignal<PreviewModel>()
  const [failed, setFailed] = createSignal(false)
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
    () => [application(), props.sections] as const,
    ([app, sections]) => {
      setFailed(false)
      if (app !== undefined) {
        const next = createMothershipPreview(sections, untrack(themePalette), (index) =>
          props.onSection(index),
        )
        app.stage.addChild(next.scene)
        setPreview(next)
        return next.destroy
      }
    },
  )
  const frame = (): PreviewFrame | undefined => {
    const app = application()
    const model = preview()
    const {height, width} = size()
    const {pitch, yaw} = orbit.angle()
    const selected = props.selected
    const view = props.mode
    return app !== undefined && model !== undefined && width > 0 && height > 0 && !failed()
      ? {app, height, model, pitch, selected, view, width, yaw}
      : undefined
  }
  const settled = usePreviewMotion(frame, () => setFailed(true))
  usePreviewTheme({
    application,
    onRenderError: () => setFailed(true),
    palette: themePalette,
    preview,
  })
  return (
    <div class="relative border border-line/65 bg-deep">
      <div
        ref={setElement}
        role="group"
        aria-label={props.label}
        aria-busy={!settled() && !failed() && !error() ? 'true' : 'false'}
        tabindex={orbiting() ? 0 : undefined}
        class={[
          [
            'h-[clamp(17rem,49vh,29rem)] w-full select-none focus-visible:outline focus-visible:outline-signal',
            '[&>canvas]:block [&>canvas]:max-w-full',
          ].join(' '),
          {
            'cursor-grab': orbiting() && !orbit.dragging(),
            'cursor-grabbing': orbiting() && orbit.dragging(),
            'touch-none': orbiting(),
          },
        ]}
        onKeyDown={orbit.onKeyDown}
        onLostPointerCapture={orbit.onLostPointerCapture}
        onPointerCancel={orbit.onPointerCancel}
        onPointerDown={orbit.onPointerDown}
        onPointerMove={orbit.onPointerMove}
        onPointerUp={orbit.onPointerUp}
      />
      <Show when={props.mode === 'section' && (settled() || failed() || error())}>
        <div class="pointer-events-none absolute inset-0">{props.children}</div>
      </Show>
      <Show when={error() || failed()}>
        <p class="absolute inset-x-4 top-2 text-xs text-error">지도 렌더링 오류</p>
      </Show>
    </div>
  )
}
