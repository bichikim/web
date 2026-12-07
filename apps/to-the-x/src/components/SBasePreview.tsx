import {createSignal, lazy, Loading, Show} from 'solid-js'
import {mothershipId} from '../game/mothership-fleet'
import {stationHost} from '../game/orbital-station'
import type {GameState} from '../game/types'
import type {ChartView} from '../rendering/chart'
import type {PreviewAngle} from '../use-preview-orbit'
import {type ShipDeckView, SShipDeck} from './SShipDeck'
import {SStationPreview} from './SStationPreview'

const SColonyPreview = lazy(() => import('./SColonyPreview'))

interface SBasePreviewProps {
  readonly state: GameState
  readonly view: ChartView
  readonly selection: string
  readonly facility?: string
  readonly facilityToLocate?: {readonly id: string}
  readonly onColonyOverview?: () => void
  readonly onFacilitySelect?: (id: string) => void
  readonly onSelect?: (id: string) => void
}

export const SBasePreview = (props: SBasePreviewProps) => {
  const [decks, setDecks] = createSignal<ReadonlyMap<string, ShipDeckView>>(new Map())
  const orbits = new Map<string, PreviewAngle>()
  const ship = () => mothershipId(props.state)
  const colony = () =>
    props.view === 'colony' && props.state.planets.find((planet) => planet.id === props.selection)
  const station = () => props.view === 'colony' && stationHost(props.state, props.selection)
  const rememberDeck = (view: ShipDeckView) => {
    const id = ship()
    setDecks((previous) => new Map(previous).set(id, view))
  }
  return (
    <>
      <Show when={props.view === 'ship'}>
        <SShipDeck
          state={props.state}
          selection={props.selection}
          moduleToLocate={props.facilityToLocate}
          onSelect={props.onSelect}
          deckView={decks().get(ship())}
          onViewChange={rememberDeck}
        />
      </Show>
      <Show when={station()}>
        {(host) => (
          <SStationPreview
            host={host()}
            facility={props.facility}
            seed={props.state.seed}
            savedAngle={(id) => orbits.get(id)}
            onAngleChange={(id, angle) => orbits.set(id, angle)}
            onFacilitySelect={props.onFacilitySelect}
          />
        )}
      </Show>
      <Show when={colony()}>
        {(planet) => (
          <Loading>
            <SColonyPreview
              planet={planet()}
              state={props.state}
              facility={props.facility}
              facilityToLocate={props.facilityToLocate?.id}
              savedAngle={(id) => orbits.get(id)}
              onAngleChange={(id, angle) => orbits.set(id, angle)}
              onColonyOverview={props.onColonyOverview}
              onFacilitySelect={props.onFacilitySelect}
            />
          </Loading>
        )}
      </Show>
    </>
  )
}
