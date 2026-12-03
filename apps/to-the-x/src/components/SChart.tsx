import {createChartSelection} from './chart-selection'
import {layoutSystemPlanets} from '../game/generation/system-layout'
import {homeRuptured} from '../game/home-ruptured'
import {SYSTEM_DISPLAY, systemLayout} from '../rendering/system-layout'
import {nearbyCamera} from '../rendering/nearby-camera'
import {useChartScene} from '../use-chart-scene'
import {useChartHover} from '../use-chart-hover'
import {SChartTooltip} from './SChartTooltip'
import {type Accessor, createEffect, createMemo, createSignal, Show, untrack} from 'solid-js'
import type {ChartOptions, RenderedChart} from '../rendering/chart'
import {currentSystem} from '../game/state'
import {
  chartContext,
  type ChartContext,
  type ChartFocus,
  focusedCamera,
  MAP_FRAME,
  MAX_LOCAL_ZOOM,
  overviewCamera,
  systemPosition,
  targetCamera,
} from '../rendering/navigation-camera'
import {type CameraView, useChartCamera} from '../use-chart-camera'
import {createChartInput} from './chart-input'
import {SChartZoom} from './SChartZoom'
import {SBasePreview} from './SBasePreview'
const ZOOM_STEP = 1.25
const ANCHOR_RADIUS = 16
const chartFit = (element: HTMLElement | undefined) =>
  element === undefined
    ? 1
    : Math.min(element.clientWidth / MAP_FRAME.width, element.clientHeight / MAP_FRAME.height)
const homeCamera = (state: ChartOptions['state']) => {
  const {origin} = state
  const home = layoutSystemPlanets(state, origin.system, SYSTEM_DISPLAY).find(
    ({planet}) => planet.id === origin.planet,
  )
  return focusedCamera(origin.system, state, home)
}
const systemCamera = (state: ChartOptions['state'], system: string | null) => {
  const {location} = state
  const planet =
    location.kind === 'orbit' && location.system === system
      ? state.planets.find((body) => body.id === location.planet)
      : undefined
  if (planet?.id === state.origin.planet && homeRuptured(state)) {
    return homeCamera(state)
  }
  return focusedCamera(system, state, planet?.host)
}
export interface SChartProps extends ChartOptions {
  readonly onOpen?: (id: string) => void
  readonly onHomeRuptureEnd?: () => void
  readonly facility?: string
  readonly facilityToLocate?: {readonly id: string}
  readonly onColonyOverview?: () => void
  readonly onFacilitySelect?: (id: string) => void
  readonly focus: ChartFocus
  readonly onNavigate: (context: ChartContext) => void
}
const useHomeRuptureFocus = (props: SChartProps, reset: (view: CameraView) => void) => {
  createEffect(
    () => props.onHomeRuptureEnd,
    (finish) => {
      if (
        finish !== undefined &&
        props.view === 'system' &&
        props.system === props.state.origin.system
      ) {
        reset(homeCamera(props.state))
      }
    },
  )
}
const createTargetReveal = (props: SChartProps) => {
  let revealed: {readonly camera: CameraView; readonly revision: number} | undefined
  const apply =
    (reset: (view: CameraView) => void) => (scene: RenderedChart, shortEdge: number) => {
      const {focus, state, view} = untrack(() => ({
        focus: props.focus,
        state: props.state,
        view: props.view,
      }))
      const {revision, system, target} = focus
      if (
        view !== 'system' ||
        revision === revealed?.revision ||
        system === null ||
        target === undefined
      ) {
        return
      }
      const landmark = scene.landmark?.(target)
      if (landmark === undefined) {
        return
      }
      const camera = targetCamera(system, state, landmark, shortEdge)
      revealed = {camera, revision}
      reset(camera)
    }
  return {
    apply,
    current: () => (revealed?.revision === props.focus.revision ? revealed.camera : undefined),
  }
}

const useMapViewTransition = (
  props: SChartProps,
  camera: Accessor<CameraView>,
  zoomTarget: Accessor<ChartFocus | undefined>,
  remembered: Map<string, CameraView>,
) => {
  createEffect(
    () => [camera(), props.view] as const,
    ([view, mode]) => {
      if (mode === 'galaxy' || mode === 'system') {
        const anchor = mode === 'system' ? props.system : zoomTarget()?.system
        const context = chartContext(view, props.state, {x: 0, y: 0}, anchor ?? undefined)
        remembered.set(context.view === 'galaxy' ? 'galaxy' : context.system, view)
        props.onNavigate(context)
      }
    },
  )
}

const chartSize = (host: HTMLDivElement | undefined) => ({
  height: host?.clientHeight ?? MAP_FRAME.height,
  width: host?.clientWidth ?? MAP_FRAME.width,
})
const galaxyHomeCamera = (state: ChartOptions['state'], host: HTMLDivElement | undefined) =>
  nearbyCamera(state, currentSystem(state) ?? state.origin.system, chartSize(host))

export const SChart = (props: SChartProps) => {
  const [element, setElement] = createSignal<HTMLDivElement>()
  const reveal = createTargetReveal(props)
  const remembered = new Map<string, CameraView>()
  const enabled = () => props.view === 'galaxy' || props.view === 'system'
  const [anchorTarget, setZoomTarget] = createSignal<ChartFocus>()
  const zoomTarget = createMemo(() => {
    const target = anchorTarget()
    return target?.revision === props.focus.revision ? target : undefined
  })
  const zoomRange = createMemo(() => {
    const system = zoomTarget()?.system ?? props.system ?? props.state.origin.system
    return {
      end: systemLayout(props.state, system).start,
      start: nearbyCamera(props.state, system, chartSize(element())).scale,
    }
  })
  const initialCamera = () => {
    const {restore, system, target, view} = props.focus
    const previous = restore
      ? remembered.get(view === 'galaxy' ? 'galaxy' : (system ?? ''))
      : undefined
    if (previous !== undefined) {
      return previous
    }
    if (target !== undefined && system !== null) {
      return reveal.current() ?? overviewCamera(system, props.state)
    }
    return view === 'galaxy' && system !== null
      ? nearbyCamera(props.state, system, chartSize(element()))
      : systemCamera(props.state, system)
  }
  const camera = useChartCamera({
    enabled,
    initial: initialCamera,
    maximum: () =>
      systemLayout(props.state, zoomTarget()?.system ?? props.system ?? props.state.origin.system)
        .zoom * MAX_LOCAL_ZOOM,
    resolveAnchor: (point, view) => {
      if (props.view === 'galaxy') {
        const system = chartContext(view, props.state, point).system
        const position = systemPosition(system, props.state)
        const anchor = {
          x: (position.x - MAP_FRAME.width / 2) * view.scale + view.x,
          y: (position.y - MAP_FRAME.height / 2) * view.scale + view.y,
        }
        if (
          Math.hypot(anchor.x - point.x, anchor.y - point.y) <=
          ANCHOR_RADIUS / chartFit(element())
        ) {
          if (zoomTarget()?.system !== system) {
            setZoomTarget({revision: props.focus.revision, system})
          }
          return anchor
        }
      }
      return point
    },
    scope: () => `${props.state.seed}:${props.state.galaxy}:${props.focus.revision}`,
    zoomRange,
  })
  const input = createChartInput({camera, enabled, unitsPerPixel: () => 1 / chartFit(element())})
  const hover = useChartHover({
    camera: camera.view,
    element,
    onHover: (id) => props.onHover?.(id),
    state: () => props.state,
  })
  const selection = createChartSelection({
    canSelect: camera.canSelect,
    onOpen: (id) => props.onOpen?.(id),
    onPointerDown: input.onPointerDown,
    onSelect: (id) => props.onSelect(id),
  })
  const handleReset = () =>
    camera.reset(
      props.view === 'galaxy'
        ? galaxyHomeCamera(props.state, element())
        : systemCamera(
            props.state,
            props.system ?? chartContext(camera.view(), props.state).system,
          ),
    )
  useHomeRuptureFocus(props, camera.reset)
  const {error} = useChartScene({
    camera: () => (enabled() ? camera.view() : focusedCamera(null)),
    element,
    onHomeRuptureEnd: () => props.onHomeRuptureEnd?.(),
    onViewport: reveal.apply(camera.reset),
    options: () => ({
      clock: props.clock,
      homeRupture: props.onHomeRuptureEnd !== undefined,
      onHover: hover.show,
      onSelect: selection.onSelect,
      selection: props.selection,
      state: props.state,
      system: props.view === 'galaxy' ? (zoomTarget()?.system ?? props.system) : props.system,
      view: props.view,
    }),
  })
  useMapViewTransition(props, camera.view, () => zoomTarget(), remembered)
  return (
    <div class="relative h-full min-h-0 min-w-0 flex-1 overflow-hidden">
      <div
        class={[
          'h-full w-full [&>canvas]:block [&>canvas]:h-full [&>canvas]:w-full',
          {
            'cursor-grabbing': camera.dragging(),
            hidden: !enabled(),
            'touch-none select-none': enabled(),
          },
        ]}
        role="img"
        aria-label="평면 2D 항해 지도"
        {...input}
        ref={setElement}
        onPointerDown={selection.onPointerDown}
        onDblClick={selection.onOpen}
      />
      <SBasePreview
        state={props.state}
        view={props.view}
        selection={props.selection}
        facility={props.facility}
        facilityToLocate={props.facilityToLocate}
        onColonyOverview={props.onColonyOverview}
        onFacilitySelect={props.onFacilitySelect}
        onSelect={props.onSelect}
      />
      <Show when={enabled()}>
        <SChartZoom
          scale={
            camera.view().scale /
            (props.view === 'system'
              ? systemLayout(props.state, props.system ?? props.state.origin.system).zoom
              : 1)
          }
          onIncrease={() => camera.zoomInput(ZOOM_STEP)}
          onDecrease={() => camera.zoomInput(1 / ZOOM_STEP)}
          onReset={handleReset}
        />
      </Show>
      <Show when={enabled() && error()}>
        <p class="absolute inset-x-6 top-6 text-sm text-error">{error()}</p>
      </Show>
      <SChartTooltip name={hover.name()} style={hover.style()} />
    </div>
  )
}
