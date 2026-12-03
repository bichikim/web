import {BALANCE} from './balance'
import {colonyOutput} from './facilities'
import {groundAvailablePower, type GroundPowerBudget, groundWorkEnergy} from './ground-power'
import {baseSharingPoint, canExchange, shipSharingPoint} from './resource-sharing'
import {SETTINGS} from './settings/current'
import {spendableEnergy} from './state'
import type {GameDraft, GameState, Planet} from './types'

type Craft = GameDraft['crafts'][number]
interface ColonyPowerBudget extends GroundPowerBudget {
  reservedConsumables: number
  reservedWork?: number
}
export type CraftColonyPower = ReadonlyMap<string, ColonyPowerBudget>
type SupplyStock = Pick<GameDraft['cargo'], 'food' | 'consumables'>
interface Supplier {
  readonly stock: SupplyStock
  readonly energy: number
  readonly reservedConsumables?: number
  readonly spendEnergy: (amount: number) => void
}

const colonyCanSupply = (planet: Planet, turn: number) =>
  planet.colony && (planet.destroyAtTurn === undefined || turn <= planet.destroyAtTurn)

/** Shares each colony's surplus power across all fleets during one turn. */
export const craftColonyPower = (state: GameState): CraftColonyPower =>
  new Map(
    state.planets
      .filter((planet) => colonyCanSupply(planet, state.turn))
      .map((planet) => {
        const output = colonyOutput(planet)
        const energy = groundAvailablePower(state, planet, output.energy)
        return [
          planet.id,
          {
            energy,
            localPowerReserve: Math.max(0, output.energy - energy),
            reservedConsumables: output.consumed.consumables ?? 0,
            reservedWork: groundWorkEnergy(state, planet),
          },
        ]
      }),
  )

export const craftSharingPoint = (planet: Planet) => ({
  range: BALANCE.localSharingDistance,
  system: planet.system,
  x: planet.x,
  y: planet.y,
})

const suppliersFor = (state: GameDraft, craft: Craft, power: CraftColonyPower): Supplier[] => {
  const planet = state.planets.find((entry) => entry.id === craft.planet)
  const mothership = shipSharingPoint(state, state)
  const point = planet === undefined ? mothership : craftSharingPoint(planet)
  const ships = [state, ...(state.fleet ?? [])]
  const suppliers: Supplier[] = ships
    .filter(
      (ship) =>
        ship.mothership.kind === 'ready' &&
        ship.hull > 0 &&
        canExchange(point, shipSharingPoint(state, ship)),
    )
    .map((ship) => ({
      energy: spendableEnergy({...state, ...ship}),
      spendEnergy: (amount) => {
        ship.energy -= amount
      },
      stock: ship.cargo,
    }))
  for (const base of state.planets) {
    if (colonyCanSupply(base, state.turn) && canExchange(point, baseSharingPoint(base))) {
      const budget = power.get(base.id)
      const grounded = ships.filter(
        (ship) =>
          (ship.mothership.kind !== 'ready' || ship.hull <= 0) &&
          ship.location.kind === 'orbit' &&
          ship.location.planet === base.id,
      )
      suppliers.push({
        energy: Math.min(
          Math.max(0, (budget?.energy ?? 0) - (budget?.reservedWork ?? 0)),
          ...grounded.map((ship) => spendableEnergy({...state, ...ship})),
        ),
        reservedConsumables: budget?.reservedConsumables,
        spendEnergy: (amount) => {
          if (budget !== undefined) {
            budget.energy -= amount
          }
          for (const ship of grounded) {
            ship.energy -= amount
          }
        },
        stock: base.warehouse,
      })
    }
  }
  return suppliers
}

const usableStock = (supplier: Supplier, resource: keyof SupplyStock) =>
  Math.max(
    0,
    supplier.stock[resource] -
      (resource === 'consumables' ? (supplier.reservedConsumables ?? 0) : 0),
  )

/** Takes a complete ration and enough energy to work before charging any supplier. */
export const supplyCraft = (
  state: GameDraft,
  craft: Craft,
  power: CraftColonyPower,
  demand: {readonly energy: number; readonly minimumEnergy: number},
): boolean => {
  const suppliers = suppliersFor(state, craft, power)
  const rations = {
    consumables: SETTINGS.operations.craftConsumables,
    food: SETTINGS.operations.craftFood,
  }
  const resources = ['food', 'consumables'] as const
  const available = suppliers.reduce((sum, supplier) => sum + supplier.energy, 0)
  if (
    available + craft.energy < demand.minimumEnergy ||
    suppliers.length === 0 ||
    resources.some(
      (resource) =>
        suppliers.reduce((sum, supplier) => sum + usableStock(supplier, resource), 0) <
        rations[resource],
    )
  ) {
    return false
  }
  let energy = Math.max(0, Math.min(available, demand.energy - craft.energy))
  craft.energy += energy
  for (const supplier of suppliers) {
    const taken = Math.min(energy, supplier.energy)
    supplier.spendEnergy(taken)
    energy -= taken
    for (const resource of resources) {
      const amount = Math.min(usableStock(supplier, resource), rations[resource])
      supplier.stock[resource] -= amount
      rations[resource] -= amount
    }
  }
  return true
}
