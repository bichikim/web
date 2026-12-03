import {type Accessor, createMemo, createSignal} from 'solid-js'
import {GALAXY_FRAME, galaxyCatalog} from './game/generation/galaxy'
import type {GameState, SystemId} from './game/types'
import {projectPoint} from './rendering/chart-viewport'
import type {CameraView} from './use-chart-camera'

const OFFSET = 14
const LABEL_WIDTH = 120
const LABEL_HEIGHT = 30
export interface UseChartHoverProps {
  /** World coordinates used by the chart. */
  readonly state: Accessor<GameState>
  /** Current camera projection. */
  readonly camera: Accessor<CameraView>
  /** Mounted chart host, omitted until mount. */
  readonly element: Accessor<HTMLElement | undefined>
  /** Forwards the pointed object without changing selection; omitted suppresses external inspection. */
  readonly onHover?: (id: string | null) => void
}
/** Projects one transient DOM nameplate independently of the GPU scene lifecycle. */
export const useChartHover = (props: UseChartHoverProps) => {
  const [hovered, setHovered] = createSignal<string | null>(null)
  const marker = createMemo(() => {
    const id = hovered()
    return id === null ? undefined : galaxyCatalog(props.state()).byId.get(id as SystemId)
  })
  const style = () => {
    const host = props.element()
    const target = marker()
    const width = host?.clientWidth ?? 0
    const height = host?.clientHeight ?? 0
    const fit = Math.min(width / GALAXY_FRAME.width, height / GALAXY_FRAME.height)
    const point =
      target === undefined
        ? {x: 0, y: 0}
        : projectPoint(
            {
              x: target.x * GALAXY_FRAME.width,
              y: target.y * GALAXY_FRAME.height,
            },
            props.camera(),
          )
    const x = width / 2 + (point.x - GALAXY_FRAME.width / 2) * fit + OFFSET
    const y = height / 2 + (point.y - GALAXY_FRAME.height / 2) * fit - LABEL_HEIGHT
    return {
      '--hover-x': `${Math.max(0, Math.min(width - LABEL_WIDTH, x))}px`,
      '--hover-y': `${Math.max(0, Math.min(height - LABEL_HEIGHT, y))}px`,
    }
  }
  const show = (id: string | null) => {
    setHovered(id)
    props.onHover?.(id)
  }
  return {name: () => marker()?.name, show, style}
}
