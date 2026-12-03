import {mothershipId, objectMothership, selectMothership} from '../game/mothership-fleet'
import {locationName} from '../game/presentation'
import {createMemo, createSignal, Show} from 'solid-js'
import {useJourneyClock} from '../use-journey-clock'
import type {GameController} from '../use-game'
import {SFlightHeader} from './SFlightHeader'
import {type NavigationRequest, SNavigation} from './SNavigation'
import {SNotice} from './SNotice'
import {SOrders} from './SOrders'
import {SSettings} from './SSettings'
import {SEncounter} from './SEncounter'
import {SEnding} from './SEnding'

interface CommandSelection {
  readonly id: string
  readonly part?: string
  readonly revision: number
}

export const SGame = (props: {readonly game: GameController; readonly visible: boolean}) => {
  const [selection, setSelection] = createSignal<CommandSelection>({id: '', revision: 0})
  const [mother, setMother] = createSignal<string>()
  const calendar = useJourneyClock(
    () => props.game.clock(),
    () => props.game.state()?.phase === 'lost',
  )
  const commandActual = createMemo(() => {
    const state = props.game.state()
    return state === null
      ? null
      : (selectMothership(state, mother() ?? mothershipId(state)) ?? state)
  })
  const commandPlanned = createMemo(() => {
    const state = props.game.projected()
    return state === null
      ? null
      : (selectMothership(state, mother() ?? mothershipId(state)) ?? state)
  })
  const [navigation, setNavigation] = createSignal<NavigationRequest>()
  const handleSelect = (id: string, part?: string) => {
    const state = props.game.projected()
    const owner = state === null ? undefined : objectMothership(state, id)
    if (owner !== undefined) {
      setMother(owner.shipId)
    }
    setSelection((previous) => ({id, part, revision: previous.revision + 1}))
  }
  const handleLocate = (id: string) =>
    setNavigation((previous) => ({id, revision: (previous?.revision ?? 0) + 1}))
  return (
    <Show when={props.game.state()}>
      {(actual) => (
        <Show when={props.game.projected()}>
          {(planned) => (
            <main class="flex h-dvh min-h-0 w-full flex-col overflow-hidden">
              <h1 class="sr-only">{locationName(planned())}</h1>
              <SFlightHeader
                planned={planned()}
                onLocate={handleLocate}
                monthDay={calendar.day()}
                timeOfDay={calendar.time()}
                paused={props.game.clock()?.paused}
                clockBusy={props.game.busy()}
                onPauseChange={props.game.setPaused}
              />
              <SNavigation
                clock={props.game.clock()}
                monthDay={calendar.day()}
                state={planned()}
                onCommanderOrder={
                  props.game.clock()?.paused ? undefined : props.game.commanderOrder
                }
                onSelect={handleSelect}
                target={navigation()}
                onHomeRuptureEnd={
                  props.game.homeRupture() ? props.game.finishHomeRupture : undefined
                }
              >
                <a class="s-nav-action" href="#/encyclopedia">
                  백과사전
                </a>
                <SSettings game={props.game} />
              </SNavigation>
              <SOrders
                actual={commandActual()!}
                planned={commandPlanned()!}
                selection={selection().id}
                selectionPart={selection().part}
                selectionRevision={selection().revision}
                game={props.game}
              >
                <SEncounter actual={actual()} game={props.game} />
                <SEnding actual={actual()} game={props.game} />
              </SOrders>
              <SNotice
                message={props.visible ? props.game.notice() : ''}
                onDismiss={() => props.game.setNotice('')}
              />
            </main>
          )}
        </Show>
      )}
    </Show>
  )
}
