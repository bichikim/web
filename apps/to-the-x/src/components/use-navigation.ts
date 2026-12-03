import {type Accessor, createEffect, createMemo, createSignal, untrack} from 'solid-js'
import {
  mothershipFleet,
  mothershipId,
  objectMothership,
  selectMothership,
} from '../game/mothership-fleet'
import {systemCrafts} from '../game/system-crafts'
import {galaxyCatalog} from '../game/generation/galaxy'
import {discoveryLevel} from '../game/discovery'
import {MODULES} from '../game/catalog'
import {facilityHost, stationId, stationName} from '../game/orbital-station'
import {currentSystem} from '../game/state'
import {stellarObjects, stellarSystemId} from '../game/stellar-objects'
import {DISCOVERY_LEVELS, type GameState, type SystemId} from '../game/types'
import type {ChartView} from '../rendering/chart'
import type {ChartContext, ChartFocus} from '../rendering/navigation-camera'
export type NavigationTab = ChartContext['view'] | 'base'
export interface NavigationRequest {
  readonly id: string
  readonly revision: number
}
export interface NavigationOptions {
  readonly state: Accessor<GameState>
  readonly target?: Accessor<NavigationRequest | undefined>
  readonly onSelect: (id: string, part?: string) => void
}
const navigationTargets = (
  state: GameState,
  view: Exclude<ChartView, 'colony'>,
  system: SystemId,
) => {
  const catalog = galaxyCatalog(state)
  switch (view) {
    case 'galaxy':
      return catalog.systems
    case 'ship':
      return Object.entries(MODULES).map(([id, module]) => ({id, name: module.name}))
    case 'system':
      return [
        ...state.planets
          .filter((planet) => planet.system === system)
          .flatMap((planet) => [
            {id: planet.id, name: planet.name},
            ...(planet.orbitalStation
              ? [{id: stationId(planet.id), name: stationName(planet)}]
              : []),
          ]),
        ...mothershipFleet(state)
          .filter(
            (ship) =>
              ship.mothership.kind !== 'unbuilt' &&
              ship.location.kind !== 'warp' &&
              ship.location.system === system,
          )
          .map((ship) => ({id: ship.shipId, name: ship.shipName})),
        ...systemCrafts(state, system).map((craft) => ({id: craft.id, name: craft.name})),
        ...stellarObjects(state, system)
          .filter((star) => star.id !== `star:${system}`)
          .map((star) => ({id: star.id, name: star.name})),
        {id: `star:${system}`, name: `${catalog.byId.get(system)?.name ?? system} 항성`},
      ]
  }
}
const locationSystem = (location: GameState['location']) =>
  location.kind === 'warp' ? location.from : location.system
const initialTarget = ({location, origin, planets}: GameState) => {
  const system = locationSystem(location)
  const planet =
    location.kind === 'orbit'
      ? location.planet
      : location.kind === 'cruise'
        ? location.target
        : (planets.find((entry) => entry.system === system)?.id ?? origin.planet)
  return {planet, system}
}
const ownedColonies = (state: GameState) =>
  state.planets.filter((planet) => planet.belt === undefined && planet.colony)

const unsettledPlanet = (state: GameState, id: string) =>
  state.planets.find(
    (planet) =>
      planet.id === id &&
      planet.belt === undefined &&
      !planet.colony &&
      (planet.destroyAtTurn === undefined || state.turn <= planet.destroyAtTurn) &&
      (planet.surveyed || discoveryLevel(state, planet.system) >= DISCOVERY_LEVELS.planets),
  )

const ownedMotherships = (state: GameState) =>
  mothershipFleet(state)
    .filter((ship) => ship.mothership.kind !== 'unbuilt')
    .map((ship) => ({id: ship.shipId, name: ship.shipName, view: 'ship' as const}))

const ownedBases = (state: GameState, colonies: ReturnType<typeof ownedColonies>) => [
  ...colonies.map((planet) => ({
    id: planet.id,
    name: planet.name,
    planet,
    view: 'colony' as const,
  })),
  ...colonies
    .filter(({orbitalStation}) => orbitalStation)
    .map((planet) => ({
      id: stationId(planet.id),
      name: planet.name,
      planet,
      station: true,
      view: 'colony' as const,
    })),
  ...ownedMotherships(state),
]

const visibleSelection = (
  view: ChartView,
  id: string,
  targets: readonly {readonly id: string}[],
  state: GameState,
): string => {
  if (view === 'ship') {
    return id in MODULES ? id : 'ship'
  }
  if (targets.some((target) => target.id === id)) {
    return id
  }
  return view === 'galaxy' ? (currentSystem(state) ?? state.origin.system) : (targets[0]?.id ?? '')
}

const mothershipSystem = (game: GameState, id: string) =>
  currentSystem(game.fleet?.find((ship) => ship.shipId === id) ?? game)

const useChartView = (state: Accessor<GameState>, mother: Accessor<string>, initial: SystemId) => {
  const [view, setView] = createSignal<ChartView>('system')
  const tab = createMemo<NavigationTab>(() => {
    const current = view()
    return current === 'galaxy' || current === 'system' ? current : 'base'
  })
  const mapView = createMemo<ChartContext['view']>((previous = 'system') => {
    const current = tab()
    return current === 'base' ? previous : current
  })
  const [browsedSystem, setBrowsedSystem] = createSignal(initial)
  const [focus, setFocus] = createSignal<ChartFocus>({revision: 0, system: initial})
  const focusSystem = (target: Omit<ChartFocus, 'revision'>) =>
    setFocus((previous) => ({...target, revision: previous.revision + 1}))
  createEffect(
    state,
    (current, previous) => {
      const id = mother()
      const system = mothershipSystem(current, id)
      if (
        previous?.seed !== current.seed ||
        previous.galaxy !== current.galaxy ||
        mothershipSystem(previous, id) !== system
      ) {
        setBrowsedSystem(system ?? browsedSystem())
        focusSystem({system, view: view() === 'galaxy' ? 'galaxy' : 'system'})
      }
    },
    {defer: true},
  )
  return {browsedSystem, focus, focusSystem, mapView, setBrowsedSystem, setView, tab, view}
}

const watchNavigationRequests = (
  target: NavigationOptions['target'],
  locate: (id: string) => void,
) => {
  if (target !== undefined) {
    createEffect(target, (request) => {
      if (request !== undefined) {
        locate(request.id)
      }
    })
  }
}

const watchSelectedBase = (
  bases: Accessor<ReturnType<typeof ownedBases>>,
  activeBase: Accessor<string>,
  onBaseLost: (next: string | undefined) => void,
) => {
  createEffect(
    bases,
    (available) => {
      const active = activeBase()
      if (active !== '' && !available.some((base) => base.id === active)) {
        onBaseLost(available[0]?.id)
      }
    },
    {defer: true},
  )
}

interface BaseNavigationOptions {
  readonly state: Accessor<GameState>
  readonly view: Accessor<ChartView>
  readonly mother: Accessor<string>
  readonly selection: Accessor<string>
  readonly system: Accessor<SystemId>
  readonly onOpen: (id: string, view: 'ship' | 'colony') => void
}

const useBaseNavigation = (options: BaseNavigationOptions) => {
  const colonies = createMemo(() => ownedColonies(options.state()))
  const bases = createMemo(() => ownedBases(options.state(), colonies()))
  const [lastBase, setLastBase] = createSignal('')
  const [previewId, setPreviewId] = createSignal<string>()
  const previewPlanet = createMemo(() => {
    const id = previewId()
    return options.view() === 'colony' && id !== undefined
      ? unsettledPlanet(options.state(), id)
      : undefined
  })
  const selectedBase = () => {
    const view = options.view()
    return view === 'ship'
      ? options.mother()
      : view === 'colony' && previewPlanet() === undefined
        ? options.selection()
        : ''
  }
  const closePreview = () => {
    const wasOpen = previewId() !== undefined
    setPreviewId(undefined)
    return wasOpen
  }
  const chooseBase = (id: string) => {
    const base = bases().find((entry) => entry.id === id)
    if (base !== undefined) {
      setLastBase(id)
      closePreview()
      options.onOpen(id, base.view)
    }
  }
  const choosePreferredBase = () => {
    const available = bases()
    const selected = options.selection()
    const last = lastBase()
    const preferred =
      available.find((base) => base.id === selected) ??
      available.find((base) => base.id === last) ??
      available[0]
    if (preferred !== undefined) {
      chooseBase(preferred.id)
    }
  }
  const openTarget = (id: string) => {
    if (options.view() !== 'system') {
      return
    }
    if (bases().some((base) => base.id === id)) {
      chooseBase(id)
      return
    }
    const planet = unsettledPlanet(options.state(), id)
    if (planet?.system === options.system()) {
      setPreviewId(id)
      options.onOpen(id, 'colony')
    }
  }
  return {
    bases,
    chooseBase,
    choosePreferredBase,
    closePreview,
    openTarget,
    previewPlanet,
    selectedBase,
  }
}

const baseControls = ({
  bases,
  chooseBase,
  openTarget,
  previewPlanet,
  selectedBase,
}: ReturnType<typeof useBaseNavigation>) => ({
  bases,
  chooseBase,
  openTarget,
  previewPlanet,
  selectedBase,
})

export const useNavigation = (options: NavigationOptions) => {
  const [mother, setMother] = createSignal(untrack(() => mothershipId(options.state())))
  const detail = createMemo(() => selectMothership(options.state(), mother()) ?? options.state())
  const location = createMemo(() => mothershipSystem(options.state(), mother()))
  const initial = untrack(() => initialTarget(options.state()))
  const {browsedSystem, focus, focusSystem, mapView, setBrowsedSystem, setView, tab, view} =
    useChartView(options.state, mother, initial.system)
  const [selection, setSelection] = createSignal(initial.planet)
  const [hovered, setHovered] = createSignal<string | null>(null)
  const [information, setInformation] = createSignal(false)
  const base = useBaseNavigation({
    mother,
    onOpen: (id, next) => {
      if (next === 'ship') {
        setMother(id)
      }
      setSelection(next === 'ship' ? 'ship' : id)
      setHovered(null)
      setInformation(false)
      setView(next)
      options.onSelect(id)
    },
    selection,
    state: options.state,
    system: browsedSystem,
    view,
  })
  const targets = createMemo(() => {
    const current = view()
    return current === 'colony'
      ? base.bases().filter((entry) => entry.view === 'colony')
      : navigationTargets(options.state(), current, browsedSystem())
  })
  const selected = createMemo(
    () =>
      base.previewPlanet()?.id ?? visibleSelection(view(), selection(), targets(), options.state()),
  )
  const mapTarget = () =>
    view() === 'ship' && location() !== null ? mother() : view() === 'colony' ? selected() : ''
  const navigate = (context: ChartContext) => {
    if (view() === context.view) {
      return
    }
    const system = context.view === 'system' ? context.system : browsedSystem()
    setHovered(null)
    setBrowsedSystem(system)
    setView(context.view)
    setSelection(context.view === 'system' ? `star:${system}` : system)
    options.onSelect(system)
  }
  const changeMapView = (next: ChartContext['view']) => {
    if (view() === next) {
      return
    }
    const state = options.state()
    const selectedSystem = galaxyCatalog(state).byId.get(selection() as SystemId)?.id
    const system = next === 'system' ? (selectedSystem ?? browsedSystem()) : browsedSystem()
    const systemChanged = system !== browsedSystem()
    if (systemChanged) {
      setBrowsedSystem(system)
    }
    if (mapView() !== next || systemChanged) {
      focusSystem({
        restore: true,
        system: next === 'galaxy' ? (location() ?? state.origin.system) : system,
        view: next,
      })
    }
    setHovered(null)
    setView(next)
    if (base.closePreview()) {
      setInformation(false)
    }
    const target = visibleSelection(
      next,
      selection(),
      navigationTargets(state, next, system),
      state,
    )
    options.onSelect(target.replace(/^star:/u, ''))
  }
  const selectTarget = (id: string, moduleHost?: string) => {
    setHovered(null)
    setSelection(id)
    setMother(moduleHost ?? objectMothership(options.state(), id)?.shipId ?? mother())
    if ((moduleHost !== undefined || view() === 'ship') && id in MODULES) {
      options.onSelect(moduleHost ?? mother(), id)
    } else {
      options.onSelect(id.startsWith('star:') ? stellarSystemId(id) : id)
    }
  }
  const locateTarget = (id: string, framing?: 'target') => {
    const state = options.state()
    const owner = objectMothership(state, id)
    const system =
      owner === undefined ? facilityHost(state, id)?.system : locationSystem(owner.location)
    if (system === undefined) {
      return
    }
    setMother(owner?.shipId ?? mother())
    setHovered(null)
    setInformation(false)
    base.closePreview()
    setBrowsedSystem(system)
    setView('system')
    setSelection(id)
    focusSystem({system, target: framing === 'target' ? id : undefined, view: 'system'})
    options.onSelect(id)
  }
  watchNavigationRequests(options.target, locateTarget)
  watchSelectedBase(base.bases, base.selectedBase, (next) => {
    if (next === undefined) {
      changeMapView('system')
    } else {
      base.chooseBase(next)
    }
  })
  return {
    ...baseControls(base),
    browsedSystem,
    canShowInSystem: () => mapTarget() !== '',
    changeTab: (next: NavigationTab) => {
      if (next !== 'base') {
        changeMapView(next)
      } else if (tab() !== 'base') {
        base.choosePreferredBase()
      }
    },
    detail,
    focus,
    hovered,
    hoverTarget: (id: string | null) => setHovered(id),
    information,
    navigate,
    selected,
    selectTarget,
    showInSystem: () => {
      if (base.previewPlanet() === undefined) {
        locateTarget(mapTarget(), 'target')
      } else {
        changeMapView('system')
      }
    },
    tab,
    toggleInformation: () => setInformation(!information()),
    view,
  }
}
