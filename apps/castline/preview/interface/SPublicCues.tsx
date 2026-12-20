import {For, Show} from 'solid-js'
import {canBlockProjectile, sideName} from '../duel/board'
import {ELEMENT_NAMES, POS_NAMES, SPELL_NAMES} from '../duel/catalog'
import {findSpell} from '../duel/prepare'
import {type Duel, type Side} from '../duel/types'

interface SPublicCuesProps {
  readonly duel: Duel
  readonly side: Side
  readonly spectator?: boolean
}

const SIZES = {huge: '매우 거대', large: '큼', medium: '중간', small: '작음'}

export function SPublicCues(props: SPublicCuesProps) {
  const cues = () => {
    const {casting, flying} = props.duel
    return [
      ...casting.map((cast) => ({cast, inFlight: false})),
      ...flying.map((cast) => ({cast, inFlight: true})),
    ]
  }
  return (
    <Show when={cues().length > 0}>
      <div
        class="mb-3 space-y-2 rounded-lg border border-solid border-[#705339] bg-[#302821] p-3"
        aria-label="공개 시전 단서"
      >
        <For each={cues()}>
          {({cast, inFlight}) => {
            const source = () =>
              props.spectator ? sideName(cast.source) : cast.source === props.side ? '나' : '상대'
            const target = () =>
              props.spectator
                ? sideName(cast.target.side)
                : cast.target.side === props.side
                  ? '내'
                  : '상대'
            const meteor = () => cast.id === 'meteor'
            return (
              <div>
                <strong class="block text-sm text-[#f7d4ae]">
                  {source()} · {SPELL_NAMES[cast.id]} {inFlight ? '비행 중' : '캐스팅 중'}
                </strong>
                <span class="text-xs text-[#dfc3a7]">
                  {ELEMENT_NAMES[cast.element]} ·{' '}
                  <Show when={meteor() || cast.projectile}>
                    {meteor()
                      ? `${SIZES[cast.size]} · ${cast.direction === 'overhead' ? '수직' : '비스듬히'}`
                      : '투사체'}
                    {' · '}
                  </Show>
                  {target()} {POS_NAMES[cast.target.position]} · {cast.uid}
                  <Show when={findSpell(cast.id).ignoresSmoke}>{' · 연막·수증기 통과'}</Show>
                </span>
                <Show when={inFlight}>
                  <span class="block text-xs text-[#dfc3a7]">
                    찰나 막기 {canBlockProjectile(cast) ? '가능' : '불가'} · 궤도 변경 가능
                  </span>
                </Show>
              </div>
            )
          }}
        </For>
      </div>
    </Show>
  )
}
