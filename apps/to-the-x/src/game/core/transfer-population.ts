import {PROFESSIONS} from './resources'
type Profession = (typeof PROFESSIONS)[number]
export interface PopulationPool {
  readonly population: number
  readonly professions: Readonly<Record<Profession, number>>
}
export interface PopulationPreference {
  readonly profession: Profession
  readonly amount: number
}
export interface PopulationTransfer {
  readonly moved: PopulationPool
  readonly remaining: PopulationPool
}
/** Selects existing people. Retained roles cannot be taken to satisfy an otherwise valid total. */
export const transferPopulation = (
  source: PopulationPool,
  amount: number,
  preferences: readonly PopulationPreference[],
  retained: Readonly<Partial<Record<Profession, number>>> = {},
): PopulationTransfer | null => {
  if (amount < 0 || amount > source.population || !Number.isFinite(amount)) {
    return null
  }
  const moved = {crew: 0, researcher: 0, worker: 0}
  let unfilled = amount
  const take = (profession: Profession, maximum: number) => {
    const count = Math.max(
      0,
      Math.min(
        unfilled,
        maximum,
        source.professions[profession] - (retained[profession] ?? 0) - moved[profession],
      ),
    )
    moved[profession] += count
    unfilled -= count
  }
  for (const preference of preferences) {
    take(preference.profession, preference.amount)
  }
  const ordinary = Math.max(
    0,
    source.population - Object.values(source.professions).reduce((sum, count) => sum + count, 0),
  )
  unfilled -= Math.min(unfilled, ordinary)
  for (const profession of PROFESSIONS) {
    take(profession, unfilled)
  }
  if (unfilled > 0) {
    return null
  }
  return {
    moved: {population: amount, professions: moved},
    remaining: {
      population: source.population - amount,
      professions: {
        crew: source.professions.crew - moved.crew,
        researcher: source.professions.researcher - moved.researcher,
        worker: source.professions.worker - moved.worker,
      },
    },
  }
}
