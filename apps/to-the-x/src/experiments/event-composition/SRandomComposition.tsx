import {MAX_SEED} from './limits'
import {SQuantityField} from './SQuantityField'
export interface SRandomCompositionProps {
  readonly seed: number
  readonly invalid?: boolean
  readonly onSeed: (seed: number) => void
  readonly onRandomize: () => void
}
export const SRandomComposition = (props: SRandomCompositionProps) => (
  <section class="space-y-3 border border-line p-3" aria-label="무작위 조합">
    <SQuantityField
      label="무작위 조합 시드"
      value={props.seed}
      maximum={MAX_SEED}
      invalid={props.invalid}
      onInput={props.onSeed}
    />
    <button class="s-button w-full" type="button" onClick={() => props.onRandomize()}>
      무작위 조합
    </button>
  </section>
)
