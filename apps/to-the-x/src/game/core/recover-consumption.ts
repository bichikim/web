import {CONVERSIONS, type ResourceAmounts} from './resources'

/** A consumed batch can recover at most its original source-equivalent amount. */
export const recoverConsumption = (consumed: ResourceAmounts, ratio: number): ResourceAmounts => {
  const recovered = Math.min(1, Math.max(0, ratio)) * (consumed.food ?? 0)
  const conversion = CONVERSIONS.recycle
  const input = conversion.inputs.food ?? 0
  const rate = input > 0 ? (conversion.outputs['food-source'] ?? 0) / input : 0
  return {'food-source': recovered * Math.min(1, rate)}
}
