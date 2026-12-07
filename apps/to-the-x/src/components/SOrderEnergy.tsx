import {createMemo} from 'solid-js'
import {orderEnergy} from '../game/engine'
import type {GameState, Order} from '../game/types'
import {formatDailyRate} from '../game/journey-time'
interface SOrderEnergyProps {
  readonly state: GameState
  readonly order: Order
  readonly label?: '필요 에너지' | '사용 에너지'
}
export const SOrderEnergy = (props: SOrderEnergyProps) => {
  const energy = createMemo(() => orderEnergy(props.state, props.order))
  const value = () => {
    const cost = energy()
    return cost.perTurn === 0
      ? String(cost.immediate)
      : cost.immediate === 0
        ? formatDailyRate(cost.perTurn)
        : `${cost.immediate} + ${formatDailyRate(cost.perTurn)}`
  }
  return (
    <output
      aria-label={props.label ?? '필요 에너지'}
      class="s-stat shrink-0 self-center whitespace-nowrap text-xs text-muted"
    >
      에너지 {value()}
    </output>
  )
}
