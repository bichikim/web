import type {AffectedPopulation} from './status-effects'
import type {ExplorationEvent} from './exploration-contract'
export const RESOURCE_IDS = [
  'metal',
  'alloy',
  'food',
  'energy-source',
  'consumables',
  'rare',
] as const
export const SOURCE_IDS = ['metal', 'food', 'energy-source'] as const
export type SourceId = (typeof SOURCE_IDS)[number]
export type ResourceId = (typeof RESOURCE_IDS)[number]
export interface SourceResources {
  readonly metal: number
  readonly food: number
  readonly 'energy-source': number
  readonly rare: number
}
export interface Resources extends SourceResources {
  readonly alloy: number
  readonly consumables: number
}
export type SystemId = string
export interface HomeOrigin {
  readonly system: SystemId
  readonly planet: string
}
export interface SystemMarker {
  readonly id: SystemId
  readonly name: string
  readonly x: number
  readonly y: number
}
export const DISCOVERY_LEVELS = {environment: 3, planets: 2, star: 1} as const
export type DiscoveryLevel = (typeof DISCOVERY_LEVELS)[keyof typeof DISCOVERY_LEVELS]
export interface SystemDiscovery {
  readonly system: SystemId
  readonly level: DiscoveryLevel
  readonly visited: boolean
}
export type Cause = 'flare' | 'collapse' | 'war'
export type StartSystemKind = 'single' | 'close-binary' | 'wide-binary' | 'multiple' | 'triple'
export type StartSystemChoice = 'single' | 'close-binary' | 'triple' | 'random'
export const MODULE_IDS = [
  'hangar',
  'shipyard',
  'construction-yard',
  'habitat',
  'storage',
  'battery',
  'reactor',
  'warp',
  'solar',
  'hydroponics',
  'recycler',
  'shield',
  'observatory',
  'exploration',
  'foundry',
  'workshop',
  'laboratory',
  'academy',
  'cloning',
  'fertility',
] as const
export type ModuleId = (typeof MODULE_IDS)[number]
export const FACILITY_IDS = [
  'construction-yard',
  'shipyard',
  'farm',
  'generator',
  'relay',
  'mine',
  'foundry',
  'workshop',
  'solar',
  'laboratory',
] as const
export type FacilityId = (typeof FACILITY_IDS)[number]
export const BUILDABLE_FACILITIES = FACILITY_IDS.filter(
  (id) => id !== 'construction-yard' && id !== 'shipyard',
)
export const INSTALLABLE_MODULES = MODULE_IDS.filter((id) => id !== 'construction-yard')
export const PROFESSION_IDS = ['crew', 'researcher', 'worker'] as const
export type Profession = (typeof PROFESSION_IDS)[number]
export type PopulationSource = Profession | 'population'
export type Professions = Readonly<Record<Profession, number>>
export interface CrewTraining {
  readonly source: PopulationSource
  readonly amount: number
  readonly progress: number
  readonly required: number
  readonly target: Profession
}
export interface Building {
  readonly id: string
  readonly kind: FacilityId
  readonly level: number
  readonly enabled: boolean
  readonly staff: number
}
export type FacilityChange = 'upgrade' | 'enable' | 'disable' | 'demolish'
export interface ManageFacilityOrder {
  readonly type: 'manage-facility'
  readonly planet: string
  readonly building: string
  readonly action: FacilityChange
}
export type ResearchId = 'recycling' | 'cultivation' | 'navigation' | 'logistics'
export interface Route {
  readonly from: SystemId
  readonly to: SystemId
  readonly required: number
  readonly progress: number
}
export interface StellarBody {
  readonly kind?: 'main-sequence' | 'black-hole'
  readonly spectral: 'M' | 'K' | 'G' | 'F' | 'A' | 'B' | 'O'
  readonly mass: number
  readonly luminosity: number
  readonly temperature: number
  readonly age: number
  readonly lifetime: number
  readonly horizon?: number
}
export interface StellarCompanion extends StellarBody {
  readonly id: string
  readonly name: string
  readonly orbit: number
  readonly eccentricity: number
}
export interface Star extends StellarBody {
  /** Alternate disk seed used when a rare starting composition has no playable starting world. */
  readonly formationSeed?: number
  /** Shared disk around all three stars; omitted preserves legacy primary or inner-pair models. */
  readonly planetaryOrbit?: 'circumtriple'
  readonly system: SystemId
  readonly companions?: readonly StellarCompanion[]
  readonly metallicity: number
  readonly diskMass: number
  readonly snowLine: number
}
export interface PlanetFormation {
  readonly environment?: {
    readonly atmosphere: number
    readonly stellarCalm: number
    readonly surfaceWater: number
  }
  readonly stellarTemperature?: number
  readonly heatFlux?: number
  readonly initialOrbit?: number
  readonly substellarTemperature?: number
  readonly surface?: 'lava'
  readonly coreMass?: number
  readonly hostMass?: number
  readonly kind: 'rocky' | 'icy' | 'gas-giant' | 'ice-giant'
  readonly orbit: number
  readonly eccentricity: number
  readonly period: number
  readonly mass: number
  readonly radius: number
  readonly temperature: number
}
export interface NaturalFood {
  readonly capacity: number
  readonly minimum: number
}
export interface BeltOrbit {
  readonly mass?: number
  readonly inner: number
  readonly outer: number
}
export interface SatelliteOrbit {
  readonly parent: string
  /** Planet-centred semimajor axis, in AU. */
  readonly orbit: number
  /** Planet-centred orbital period, in years. */
  readonly period: number
  readonly eccentricity: number
  readonly origin: 'regular' | 'impact'
}
export interface Planet extends AffectedPopulation {
  readonly orbitalStation?: true
  readonly disaster?: import('./planet-disaster').PlanetDisaster
  /** Explicit circumstellar host; omission preserves legacy primary or shared-binary orbits. */
  readonly host?: string
  /** Scheduled loss at the end of this turn; omission means no known turn deadline. */
  readonly destroyAtTurn?: number
  readonly satellite?: SatelliteOrbit
  /** Annular debris field in AU; absent for a planetary body, including older saves. */
  readonly belt?: BeltOrbit
  readonly formation: PlanetFormation | null
  readonly id: string
  readonly system: SystemId
  readonly name: string
  readonly x: number
  readonly y: number
  readonly radius: number
  readonly color: string
  readonly observed: number
  readonly habitat: number
  readonly years: number
  readonly surveyed: boolean
  readonly explorationChance?: number
  readonly explorationRoll?: {readonly occurred: boolean; readonly turn: number}
  readonly deposits: SourceResources
  readonly sources: SourceResources
  readonly warehouse: Resources
  readonly regeneration: number
  /** Absent on older saves; their existing stock and legacy growth limit are preserved. */
  readonly naturalFood?: NaturalFood
  readonly population: number
  readonly professions: Professions
  /** An established base, including outposts; settlementStatus derives its current classification. */
  readonly colony: boolean
  readonly buildings: readonly Building[]
  readonly groundConstruction?: readonly GroundConstruction[]
  readonly nextBuilding: number
  readonly space: number
  readonly maxSpace: number
  readonly upgrades: readonly ResearchId[]
  readonly ecological: boolean
  readonly drones: 'sleeping' | 'awake' | 'none'
}
export interface Craft {
  readonly id: string
  readonly name: string
  readonly role: 'scout' | 'miner'
  readonly status: 'docked' | 'outbound' | 'working' | 'returning' | 'abandoned'
  readonly planet: string | null
  readonly remaining: number
  readonly energy: number
  readonly allocation: number
  readonly job: SourceId | 'survey' | null
  readonly sustainable: boolean
  readonly hold: Resources
  readonly hull: number
}
export type Location =
  | {
      readonly kind: 'orbit'
      readonly system: SystemId
      readonly planet: string
    }
  | {
      readonly kind: 'cruise'
      readonly system: SystemId
      readonly from: string
      readonly target: string
      readonly distance: number
      readonly allocation: number
      readonly prepaid?: boolean
    }
  | {
      readonly kind: 'warp'
      readonly from: SystemId
      readonly to: SystemId
      readonly remaining: number
      readonly surveyed: boolean
    }
export interface Construction {
  readonly module: ModuleId | 'section' | 'scout' | 'miner' | 'mothership'
  readonly progress: number
  readonly required: number
}
export const PRODUCTION_MODULES = ['construction-yard', 'shipyard'] as const
export type ProductionModule = (typeof PRODUCTION_MODULES)[number]
export interface ShipConstruction extends Construction {
  readonly id: string
  readonly slot: number
  readonly upgrade?: number
}
interface GroundWork {
  readonly id: string
  readonly slot: string
  readonly progress: number
  readonly required: number
}
export interface GroundFacilityConstruction extends GroundWork {
  readonly kind: 'facility'
  readonly facility: FacilityId
  readonly building?: string
}
export interface GroundCraftConstruction extends GroundWork {
  readonly kind: 'craft'
  readonly role: 'scout' | 'miner'
  readonly ship: string
}
export interface GroundStationConstruction extends GroundWork {
  readonly kind: 'station'
}
export type GroundConstruction =
  | GroundFacilityConstruction
  | GroundCraftConstruction
  | GroundStationConstruction
export interface Research {
  readonly active: ResearchId | null
  readonly progress: Readonly<Record<ResearchId, number>>
  readonly completed: readonly ResearchId[]
}
export interface RouteTask {
  readonly target: SystemId
  readonly allocation: number
}
export interface JournalEntry {
  readonly turn: number
  readonly text: string
  readonly tone: 'info' | 'warning' | 'discovery'
}
export type EncounterId = 'refugees' | 'archive' | 'drones'
export type Mothership =
  | {readonly kind: 'unbuilt'}
  | {
      readonly kind: 'building'
      readonly progress: number
      readonly required: number
      readonly yard?: string
    }
  | {readonly kind: 'ready'}
export const NAMED_WORLD_GENERATION = 3
export const RESOURCE_WORLD_GENERATION = 4
export const EXPLORATION_WORLD_GENERATION = 5
export const ASTEROID_WORLD_GENERATION = 6
export const PHYSICAL_WORLD_GENERATION = 7
export const POPULATION_WORLD_GENERATION = 8
export const LAVA_WORLD_GENERATION = 9
export const SATELLITE_WORLD_GENERATION = 10
export const LARGE_SATELLITE_WORLD_GENERATION = 11
export const GAS_GIANT_WORLD_GENERATION = 12
export const CORE_LIMIT_WORLD_GENERATION = 13
export const DISK_GROWTH_WORLD_GENERATION = 14
export const HOSTED_WORLD_GENERATION = 15
export const COMPACT_WORLD_GENERATION = 16
export const WORLD_GENERATION = 17
export const STATE_VERSION = 8
export const GALAXY_KINDS = ['spiral', 'barred', 'elliptical', 'irregular'] as const
export const GALAXY_SHAPES = {
  barred: '막대나선 은하',
  elliptical: '타원 은하',
  irregular: '불규칙 은하',
  spiral: '나선 은하',
} as const
export type GalaxyKind = keyof typeof GALAXY_SHAPES
export type GalaxyChoice = GalaxyKind | 'random'
export type GalaxyShape = GalaxyKind | 'legacy'
export interface GalaxySource {
  readonly seed: number
  /** Legacy preserves previously saved coordinates; new games store the resolved morphology. */
  readonly galaxy: GalaxyShape
}
export interface MothershipState extends AffectedPopulation {
  readonly shipId?: string
  readonly shipName?: string
  readonly population: number
  readonly children: number
  readonly professions: Professions
  readonly training: CrewTraining | null
  readonly garden: number
  readonly growth: number
  readonly recoveryProgress: number
  readonly birthPolicy: 'maintain' | 'grow'
  readonly shortage: number
  readonly lifeSupported: boolean
  readonly upgrades: readonly ResearchId[]
  readonly cargo: Resources
  readonly sources: SourceResources
  readonly energy: number
  readonly generated: number
  readonly upkeep: number
  readonly hull: number
  readonly armor: number
  readonly mothership: Mothership
  readonly shields: number
  readonly modules: Readonly<Record<ModuleId, number>>
  readonly damaged: readonly ModuleId[]
  readonly priority: readonly ModuleId[]
  readonly disabled: readonly ModuleId[]
  readonly paused: readonly ModuleId[]
  /** Paused tasks owned by this mothership. */
  readonly pausedTasks: readonly string[]
  readonly sections: number
  readonly construction: Construction | null
  readonly constructionJobs?: readonly ShipConstruction[]
  readonly productionLevels?: Readonly<Partial<Record<ProductionModule, readonly number[]>>>
  readonly location: Location
  readonly routeTask: RouteTask | null
  readonly crafts: readonly Craft[]
  readonly event: EncounterId | null
}
export interface FleetMothership extends MothershipState {
  readonly shipId: string
  readonly shipName: string
}
export interface GameState extends GalaxySource, MothershipState {
  readonly commanders?: readonly import('./commanders').Commander[]
  /** Research and facility training pauses shared by the player. */
  readonly sharedPausedTasks: readonly string[]
  readonly fleet?: readonly FleetMothership[]
  readonly nextMothership?: number
  readonly version: typeof STATE_VERSION
  readonly generation: typeof WORLD_GENERATION
  readonly origin: HomeOrigin
  readonly candidate: SystemId
  readonly discoveries: readonly SystemDiscovery[]
  readonly stars: readonly Star[]
  readonly random: number
  readonly cause: Cause
  readonly turn: number
  readonly phase: 'home' | 'journey' | 'lost'
  readonly homeDeadline: number
  readonly routes: readonly Route[]
  readonly planets: readonly Planet[]
  readonly research: Research
  readonly influence: number
  /** Realized population change during the previous economic turn, excluding order transfers. */
  readonly populationChange: number
  readonly explorations?: readonly ExplorationEvent[]
  readonly encountered: readonly string[]
  readonly orders: readonly Order[]
  readonly log: readonly JournalEntry[]
}
export const TASK_ACTION_NAMES = {abandon: '포기', pause: '일시 중지', resume: '재개'} as const
export type TaskAction = keyof typeof TASK_ACTION_NAMES
export interface OrderScope {
  readonly ship?: string
}
export type Order = OrderAction & OrderScope
export type OrderAction =
  | {readonly type: 'respond-exploration'; readonly event: string; readonly choice: string}
  | {readonly type: 'dismantle-module'; readonly module: ModuleId}
  | {readonly type: 'task-control'; readonly task: string; readonly action: TaskAction}
  | {readonly type: 'toggle-module'; readonly module: ModuleId; readonly enabled: boolean}
  | {
      readonly type: 'train'
      readonly source: PopulationSource
      readonly target: Profession
      readonly amount: number
    }
  | {
      readonly type: 'transfer'
      readonly planet: string
      readonly resource: ResourceId | 'population'
      readonly amount: number
      readonly direction: 'to-ship' | 'to-base'
    }
  | ManageFacilityOrder
  | {readonly type: 'station'; readonly planet: string}
  | {readonly type: 'mothership'; readonly planet?: string; readonly fromShip?: true}
  | {readonly type: 'analyze'; readonly target: SystemId}
  | {
      readonly type: 'module'
      readonly slot?: number
      readonly module: ModuleId | 'section'
    }
  | {
      readonly type: 'route'
      readonly target: SystemId
      readonly amount: number
    }
  | {
      readonly type: 'warp'
      readonly target: SystemId
      readonly force: boolean
    }
  | {
      readonly type: 'move'
      readonly planet: string
      readonly amount: number
    }
  | {
      readonly type: 'send'
      readonly crafts: readonly string[]
      readonly planet: string
      readonly job: SourceId | 'survey'
      readonly sustainable: boolean
      readonly partial: boolean
      readonly allocation?: number
    }
  | {
      readonly type: 'return'
      readonly craft: string
    }
  | {
      readonly type: 'abandon'
      readonly craft: string
    }
  | {
      readonly type: 'research'
      readonly research: ResearchId
    }
  | {
      readonly type: 'settle'
      readonly planet: string
      readonly population: number
    }
  | {
      readonly type: 'facility'
      readonly planet: string
      readonly facility: FacilityId
    }
  | {
      readonly type: 'reclaim'
      readonly planet: string
    }
  | {
      readonly type: 'restore'
      readonly planet: string
    }
  | {
      readonly type: 'repair'
    }
  | {
      readonly type: 'craft'
      readonly planet?: string
      readonly role: 'scout' | 'miner'
    }
  | {
      readonly type: 'respond'
      readonly choice: 'assist' | 'leave' | 'study' | 'engage'
    }
  | {
      readonly type: 'priority'
      readonly module: ModuleId
    }
  | {
      readonly type: 'birth'
      readonly policy: 'maintain' | 'grow'
    }

export type Failure =
  | 'warp-out-of-range'
  | 'out-of-range'
  | 'no-mothership'
  | 'no-energy'
  | 'no-stock'
  | 'capacity'
  | 'unavailable'
  | 'busy'
  | 'no-route'
  | 'craft-away'
  | 'not-surveyed'
  | 'population'
  | 'completed'
export type GameResult =
  | {
      readonly ok: true
      readonly state: GameState
    }
  | {
      readonly ok: false
      readonly reason: Failure
    }
type Mutable<T> = T extends readonly (infer U)[]
  ? Mutable<U>[]
  : T extends object
    ? {
        -readonly [K in keyof T]: Mutable<T[K]>
      }
    : T
export type GameDraft = Mutable<GameState>
