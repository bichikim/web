export interface NaturalResource {
  readonly amount: number
  readonly minimum: number
  readonly growth: number
  readonly decay: number
}
/** Potential change of a native resource pool; capacity is applied after consumption and recovery. */
export const naturalChange = (resource: NaturalResource): number => {
  if (resource.amount === 0 || resource.amount === resource.minimum) {
    return 0
  }
  if (resource.amount < resource.minimum) {
    return -Math.min(
      resource.amount,
      Math.max(1, resource.decay * (1 - resource.amount / resource.minimum)),
    )
  }
  return resource.growth
}
