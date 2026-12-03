import {type Conversion, NODE_IDS, type ResourceAmounts} from './resources'

export interface ProductionRequest {
  readonly id: string
  readonly conversion: Conversion
  readonly work: number
}
export interface ProductionFlow {
  readonly id: string
  readonly work: number
  readonly consumed: ResourceAmounts
  readonly produced: ResourceAmounts
}
export interface ProductionResult {
  readonly inventory: ResourceAmounts
  readonly flows: readonly ProductionFlow[]
}
const EPSILON = 0.000000001
const scaled = (amounts: ResourceAmounts, work: number): ResourceAmounts =>
  Object.fromEntries(Object.entries(amounts).map(([id, amount]) => [id, amount * work]))
/** Proportional allocation; newly produced material cannot fund another request in this phase. */
export const resolveProduction = (
  inventory: ResourceAmounts,
  requests: readonly ProductionRequest[],
): ProductionResult => {
  let budget: ResourceAmounts = {...inventory}
  const fulfilled = requests.map(() => 0)
  for (let round = 0; round <= NODE_IDS.length; round += 1) {
    const currentBudget = budget
    const candidates = requests
      .map((request, index) => ({
        index,
        request,
        work: Math.max(0, request.work - fulfilled[index]),
      }))
      .filter(
        ({request, work}) =>
          work > EPSILON &&
          Object.entries(request.conversion.inputs).every(
            ([id, amount]) =>
              amount === 0 || (currentBudget[id as keyof ResourceAmounts] ?? 0) > EPSILON,
          ),
      )
    if (candidates.length === 0) {
      break
    }
    const demand = Object.fromEntries(
      NODE_IDS.map((id) => [
        id,
        candidates.reduce(
          (sum, candidate) => sum + (candidate.request.conversion.inputs[id] ?? 0) * candidate.work,
          0,
        ),
      ]),
    ) as ResourceAmounts
    const allocated = candidates.map(({request, index, work}) => ({
      index,
      request,
      work:
        work *
        Math.min(
          1,
          ...Object.entries(request.conversion.inputs).map(([id, amount]) => {
            const node = id as keyof ResourceAmounts
            return amount > 0 ? (currentBudget[node] ?? 0) / (demand[node] ?? 1) : 1
          }),
        ),
    }))
    for (const allocation of allocated) {
      fulfilled[allocation.index] += allocation.work
    }
    budget = Object.fromEntries(
      NODE_IDS.map((id) => [
        id,
        Math.max(
          0,
          (currentBudget[id] ?? 0) -
            allocated.reduce(
              (sum, allocation) =>
                sum + (allocation.request.conversion.inputs[id] ?? 0) * allocation.work,
              0,
            ),
        ),
      ]),
    )
  }
  const flows = requests.map(
    (request, index): ProductionFlow => ({
      consumed: scaled(request.conversion.inputs, fulfilled[index]),
      id: request.id,
      produced: scaled(request.conversion.outputs, fulfilled[index]),
      work: fulfilled[index],
    }),
  )
  return {
    flows,
    inventory: Object.fromEntries(
      NODE_IDS.map((id) => [
        id,
        (budget[id] ?? 0) + flows.reduce((sum, flow) => sum + (flow.produced[id] ?? 0), 0),
      ]),
    ),
  }
}
