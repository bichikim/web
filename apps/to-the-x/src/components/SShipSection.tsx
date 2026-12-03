import {For} from 'solid-js'
import {BALANCE} from '../game/balance'
import {MODULES} from '../game/catalog'
import type {GameState, ModuleId} from '../game/types'
import {
  MOTHERSHIP_GEOMETRY,
  MOTHERSHIP_SECTION_BORE,
  MOTHERSHIP_SECTION_FRAME,
} from '../rendering/mothership-design'
import type {ShipSection} from '../rendering/ship-deck-layout'

/* eslint-disable no-magic-numbers -- Coordinates define the schematic, independent of game settings. */
const {radius: RIM, size: FRAME} = MOTHERSHIP_SECTION_FRAME
const CENTER = FRAME / 2
const BORE = (RIM * MOTHERSHIP_SECTION_BORE) / MOTHERSHIP_GEOMETRY.radius.y
const INNER = BORE + 1
const OUTER = RIM - 5
const CAPACITY = BALANCE.moduleSectionSpace
const CELLS = Array.from({length: Math.ceil(CAPACITY)}, (_, slot) => slot)

const point = (radius: number, slot: number) => {
  const angle = slot * ((2 * Math.PI) / CAPACITY) - Math.PI / 2
  return [CENTER + Math.cos(angle) * radius, CENTER + Math.sin(angle) * radius] as const
}

const slotPath = (start: number, width: number) => {
  const gap = Math.min(0.075, width / 6)
  const first = start + gap
  const middle = start + width / 2
  const last = start + width - gap
  return [
    `M ${point(OUTER, first).join(' ')}`,
    `A ${OUTER} ${OUTER} 0 0 1 ${point(OUTER, middle).join(' ')}`,
    `A ${OUTER} ${OUTER} 0 0 1 ${point(OUTER, last).join(' ')}`,
    `L ${point(INNER, last).join(' ')}`,
    `A ${INNER} ${INNER} 0 0 0 ${point(INNER, middle).join(' ')}`,
    `A ${INNER} ${INNER} 0 0 0 ${point(INNER, first).join(' ')} Z`,
  ].join(' ')
}

const emptyCells = (used: number) =>
  CELLS.flatMap((slot) => {
    const start = Math.max(slot, used)
    const end = Math.min(slot + 1, CAPACITY)
    return start < end ? [slotPath(start, end - start)] : []
  })

export interface SShipSectionProps {
  /** Cross-section and its installed module spans. */
  readonly section: ShipSection
  /** Module status used to colour installed spans. */
  readonly state: Pick<GameState, 'damaged' | 'disabled' | 'paused'>
  /** Module that's open in the inspector. */
  readonly selection: string
  /** Opens a module in the inspector when supplied. */
  readonly onSelect?: (id: ModuleId) => void
}

export const SShipSection = (props: SShipSectionProps) => (
  <svg
    viewBox={`0 0 ${FRAME} ${FRAME}`}
    class="block h-full w-full"
    role="group"
    aria-label="단면 / 모듈 배치"
  >
    <circle
      cx={CENTER}
      cy={CENTER}
      r={RIM}
      class="fill-none stroke-hull-face/75 [stroke-width:1.5]"
    />
    <circle cx={CENTER} cy={CENTER} r={RIM - 3} class="fill-none stroke-hull-wallLight/70" />
    <circle
      cx={CENTER}
      cy={CENTER}
      r={BORE}
      class="fill-ink/55 stroke-hull-bore [stroke-width:1.4]"
    />
    <path d="M112 65v10m0 74v10m-47-47h10m74 0h10" class="fill-none stroke-line" />
    <For each={emptyCells(props.section.used)}>
      {(cell) => <path d={cell} class="fill-ink/55 stroke-line" />}
    </For>
    <For each={CELLS}>
      {(slot) => {
        const [x, y] = point(OUTER + 1, slot)
        const [endX, endY] = point(RIM - 0.5, slot)
        return <path d={`M${x} ${y}L${endX} ${endY}`} class="fill-none stroke-muted/65" />
      }}
    </For>
    <For each={props.section.modules}>
      {(module) => {
        const name = MODULES[module.id].name
        const [x, y] = point((INNER + OUTER) / 2, module.start + module.width / 2)
        const selected = () => props.selection === module.id
        const damaged = () => props.state.damaged.includes(module.id)
        const unavailable = () =>
          props.state.disabled.includes(module.id) || props.state.paused.includes(module.id)
        const choose = () => props.onSelect?.(module.id)
        const handleKeyDown = (event: KeyboardEvent) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault()
            choose()
          }
        }
        return (
          <g
            role="button"
            tabindex={0}
            aria-label={name}
            aria-pressed={selected() ? 'true' : 'false'}
            class="pointer-events-auto group cursor-pointer outline-none"
            onClick={choose}
            onKeyDown={handleKeyDown}
          >
            <title>{name}</title>
            <path
              d={slotPath(module.start, module.width)}
              class={[
                [
                  'transition-colors [stroke-width:1.5] group-hover:fill-signal/45',
                  'group-focus-visible:stroke-paper group-focus-visible:[stroke-width:3]',
                ].join(' '),
                {
                  '[stroke-dasharray:3_2]': unavailable(),
                  '[stroke-width:2.5]': selected(),
                  'fill-amber/25 stroke-amber': damaged(),
                  'fill-line/65 stroke-muted': !damaged() && !selected(),
                  'fill-signal/38 stroke-signal': !damaged() && selected(),
                },
              ]}
            />
            <text
              x={x}
              y={y}
              text-anchor="middle"
              dominant-baseline="central"
              class="pointer-events-none select-none fill-paper font-mono text-3"
            >
              {module.width.toLocaleString()}
            </text>
          </g>
        )
      }}
    </For>
    <text
      x={CENTER}
      y={CENTER}
      text-anchor="middle"
      dominant-baseline="central"
      class="pointer-events-none select-none fill-muted text-3"
    >
      중공 축
    </text>
  </svg>
)
