import {For, Show} from 'solid-js'
import {otherSide, sideName} from '../duel/board'
import {
  ELEMENT_NAMES,
  GROUND_NAMES,
  PHASE_NAMES,
  POS_NAMES,
  SPELL_NAMES,
  TRAPS,
} from '../duel/catalog'
import {type Duel, POSITIONS, type Side, SIDES} from '../duel/types'
import {type LogRow} from '../network/protocol'
import {STacticTrace} from './STacticTrace'
import {panel, smallLabel} from './styles'

interface SSituationProps {
  readonly duel: Duel
  readonly side: Side
  readonly history: readonly LogRow[]
  readonly spectator?: boolean
}

export function SSituation(props: SSituationProps) {
  const enemy = () => otherSide(props.side)
  const trapSides = () =>
    (props.spectator ? SIDES : [enemy()]).filter(
      (side) => props.duel.fighters[side].traps.length > 0,
    )
  const zone = (side: Side) =>
    props.spectator ? sideName(side) : side === props.side ? '내' : '상대'
  const visibleGround = () =>
    [props.side, enemy()].flatMap((side) =>
      POSITIONS.flatMap((position) => {
        const terrain = props.duel.terrain[side][position]
        return terrain ? [{...terrain, position, side}] : []
      }),
    )
  return (
    <aside class={`${panel} flex min-h-0 flex-col overflow-hidden`} aria-label="상황판">
      <div class="border-0 border-b border-solid border-[#30383e] px-4 py-3">
        <h2 class="m-0 mb-2 text-base font-semibold">전투 상황판</h2>
        <div class="space-y-1.5 text-xs leading-relaxed text-[#c2cdd0]">
          <For each={trapSides()}>
            {(side) => (
              <div>
                <strong>{zone(side)} 함정</strong> {props.duel.fighters[side].traps.length}개 ·{' '}
                <For each={props.duel.fighters[side].traps}>
                  {(trap) => (
                    <span class="mr-1 inline-block">
                      {
                        ELEMENT_NAMES[
                          trap.element ?? TRAPS[trap.id as keyof typeof TRAPS]?.element ?? 'mana'
                        ]
                      }{' '}
                      {trap.through - Math.max(trap.from, props.duel.turn) + 1}턴
                    </span>
                  )}
                </For>
              </div>
            )}
          </For>
          <Show when={props.duel.summons.length > 0}>
            <div>
              <strong>소환물</strong>{' '}
              <For each={props.duel.summons}>
                {(unit) => (
                  <div>
                    {zone(unit.side)} {POS_NAMES[unit.position]} · {SPELL_NAMES[unit.spell]} · HP{' '}
                    {unit.hp} · {unit.id}
                    <Show when={unit.attacksAt !== null}>
                      <span>
                        {' '}
                        · 공격{' '}
                        {unit.attacksAt === props.duel.turn ? '이번 턴' : `${unit.attacksAt}턴`}
                      </span>
                    </Show>
                  </div>
                )}
              </For>
            </div>
          </Show>
          <Show when={visibleGround().length > 0}>
            <div>
              <strong>지형</strong>{' '}
              <For each={visibleGround()}>
                {(site) => (
                  <span class="mr-2 inline-block">
                    {zone(site.side)} {POS_NAMES[site.position]} {GROUND_NAMES[site.status]}{' '}
                    {site.duration}턴
                  </span>
                )}
              </For>
            </div>
          </Show>
        </div>
      </div>
      <div
        class="min-h-30 flex-1 overflow-y-auto px-4 py-3 lg:max-h-[36rem]"
        aria-label="전투 기록"
        aria-live="polite"
      >
        <Show
          when={props.history.length}
          fallback={
            <p class="m-0 text-sm text-[#aebabe]">
              주문이 반영되면 여기에서 결과를 확인할 수 있어요.
            </p>
          }
        >
          <For each={props.history.toReversed()}>
            {(row) => (
              <section class="mb-3 rounded-md border border-solid border-[#2e393e] bg-[#101820] px-3 py-2">
                <h3 class={`mt-0 mb-1.5 ${smallLabel}`}>
                  {row.turn}턴 · {PHASE_NAMES[row.phase]}
                </h3>
                <ul class="m-0 list-none space-y-1 p-0 text-xs leading-relaxed text-[#dbe3e2]">
                  <For each={row.events}>
                    {(event) => (
                      <li
                        class={{
                          'text-[#a9e9d0]': event.kind === 'result',
                          'text-[#f7cc9f]': event.kind === 'counter',
                        }}
                      >
                        {event.text}
                      </li>
                    )}
                  </For>
                </ul>
                <Show when={row.trace}>{(trace) => <STacticTrace trace={trace()} />}</Show>
                <Show when={row.source}>
                  <details class="mt-2 text-xs text-[#b9d4cc]">
                    <summary class="cursor-pointer">내가 제출한 코드</summary>
                    <pre class="whitespace-pre-wrap break-words">{row.source}</pre>
                  </details>
                </Show>
              </section>
            )}
          </For>
        </Show>
      </div>
    </aside>
  )
}
