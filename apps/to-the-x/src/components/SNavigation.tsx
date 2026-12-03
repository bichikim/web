import {createEffect, createSignal, createUniqueId, Show} from 'solid-js'
import type {JSX} from '@solidjs/web'
import {type NavigationRequest, useNavigation} from './use-navigation'
import {type GameNavigationTab, SNavigationTabs} from './SNavigationTabs'
import {SCommanderRoster} from './SCommanderRoster'
import type {CommanderOrder} from '../game/commanders'
import {SChart} from './SChart'
import {SInspector} from './SInspector'
import {SSelect} from './SSelect'
import {settlementStatus} from '../game/settlement-status'
import type {GameState} from '../game/types'
import type {JourneyClock} from '../game/journey-time'
export type {NavigationRequest} from './use-navigation'
export interface SNavigationProps {
  readonly state: GameState
  readonly clock?: JourneyClock
  readonly monthDay?: number
  readonly children?: JSX.Element
  readonly onSelect: (id: string, part?: string) => void
  readonly onHomeRuptureEnd?: () => void
  readonly target?: NavigationRequest
  readonly onCommanderOrder?: (order: CommanderOrder) => void
}
interface FacilitySelection {
  readonly id: string
  readonly locate?: true
  readonly site: string
}
type OwnedBase = ReturnType<ReturnType<typeof useNavigation>['bases']>[number]
const baseOptions = (bases: readonly OwnedBase[], turn: number) =>
  bases.map((base) => {
    const label =
      base.view === 'ship'
        ? '모함'
        : 'station' in base
          ? '우주정거장'
          : settlementStatus(base.planet, turn) === 'colony'
            ? '식민지'
            : '준식민지'
    return {label: `${base.name} · ${label}`, value: base.id}
  })
interface SBasePickerProps {
  readonly navigation: ReturnType<typeof useNavigation>
  readonly turn: number
}
const SBasePicker = (props: SBasePickerProps) => (
  <div
    role="group"
    aria-label="거점"
    class="col-start-1 row-start-2 flex min-w-0 items-center gap-2 px-3 py-3"
  >
    <Show
      when={
        props.navigation.bases().length > (props.navigation.previewPlanet() === undefined ? 1 : 0)
      }
    >
      <SSelect
        aria-label="거점"
        containerClass="w-64"
        class="min-h-8 bg-panel py-1 text-xs font-medium"
        options={baseOptions(props.navigation.bases(), props.turn)}
        placeholder={props.navigation.previewPlanet()?.name}
        value={props.navigation.selectedBase()}
        onChange={props.navigation.chooseBase}
      />
    </Show>
    <button
      type="button"
      class="s-button min-h-8 shrink-0 whitespace-nowrap px-3 py-1 text-xs"
      disabled={!props.navigation.canShowInSystem()}
      onClick={() => props.navigation.showInSystem()}
    >
      항성계에서 보기
    </button>
  </div>
)
const useFacilitySelection = (
  navigation: ReturnType<typeof useNavigation>,
  onSelect: SNavigationProps['onSelect'],
) => {
  const [selectedFacility, setFacility] = createSignal<FacilitySelection>()
  const facility = () => selectedFacility()?.id
  const facilityToLocate = () => {
    const selection = selectedFacility()
    return selection?.locate ? selection : undefined
  }
  const [inspector, setInspector] = createSignal<HTMLDivElement>()
  createEffect(navigation.selectedBase, (site) => {
    setFacility((selection) => (selection?.site === site ? selection : undefined))
  })
  const clearFacility = () => {
    const selection = selectedFacility()
    if (selection !== undefined) {
      setFacility(undefined)
      if (navigation.view() === 'ship') {
        navigation.selectTarget(selection.site)
      } else {
        onSelect(selection.site)
      }
    }
  }
  const showInspector = () => {
    if (
      !globalThis.matchMedia?.('(min-width: 768px)').matches &&
      !navigation.information() &&
      inspector()?.getClientRects().length === 0
    ) {
      navigation.toggleInformation()
    }
  }
  const selectFacility = (id: string) => {
    if (facility() === id) {
      clearFacility()
      return
    }
    const site = navigation.selectedBase()
    setFacility({id, site})
    if (navigation.view() === 'ship') {
      navigation.selectTarget(id)
    } else {
      onSelect(site, id)
    }
    showInspector()
  }
  const locateFacility = (site: string, id: string) => {
    if (navigation.selectedBase() !== site) {
      navigation.chooseBase(site)
    } else if (navigation.information()) {
      navigation.toggleInformation()
    }
    setFacility({id, locate: true, site})
    if (navigation.bases().some((base) => base.id === site && base.view === 'ship')) {
      navigation.selectTarget(id, site)
    } else {
      onSelect(site, id)
    }
  }
  const selectChartTarget = (id: string) => {
    if (navigation.view() === 'ship') {
      selectFacility(id)
    } else {
      navigation.selectTarget(id)
    }
  }
  const returnFromColonyMap = () => {
    if (facility() !== undefined) {
      clearFacility()
      showInspector()
    }
  }
  return {
    clearFacility,
    facility,
    facilityToLocate,
    locateFacility,
    returnFromColonyMap,
    selectChartTarget,
    selectFacility,
    setInspector,
  }
}

export const SNavigation = (props: SNavigationProps) => {
  const navigation = useNavigation({
    onSelect: (...selection) => props.onSelect(...selection),
    state: () => props.state,
    target: () => props.target,
  })
  const [commandersOpen, setCommandersOpen] = createSignal(false)
  const choosingBase = () => !commandersOpen() && navigation.tab() === 'base'
  const changeTab = (tab: GameNavigationTab) => {
    setCommandersOpen(tab === 'commanders')
    if (tab !== 'commanders') {
      navigation.changeTab(tab)
    }
  }
  createEffect(
    () => props.target,
    (target) => {
      if (target !== undefined) {
        setCommandersOpen(false)
      }
    },
    {defer: true},
  )
  const [desktopInformation, setDesktopInformation] = createSignal(true)
  const inspectorId = createUniqueId()
  const facilities = useFacilitySelection(navigation, (...selection) =>
    props.onSelect(...selection),
  )
  return (
    <div
      class={[
        'grid min-h-0 flex-1 border-b border-line',
        {
          'grid-rows-[2.5rem_auto_minmax(0,1fr)]': choosingBase(),
          'grid-rows-[2.5rem_minmax(0,1fr)]': !choosingBase(),
          'md:grid-cols-[minmax(0,1fr)_18rem]': desktopInformation() && !commandersOpen(),
        },
      ]}
    >
      <SNavigationTabs
        tab={commandersOpen() ? 'commanders' : navigation.tab()}
        information={navigation.information()}
        baseAvailable={navigation.bases().length > 0 || navigation.previewPlanet() !== undefined}
        onChange={changeTab}
        onToggleInformation={navigation.toggleInformation}
        desktopInformation={desktopInformation()}
        inspectorId={inspectorId}
        onToggleDesktopInformation={() => setDesktopInformation((visible) => !visible)}
      >
        {props.children}
      </SNavigationTabs>
      <Show when={choosingBase()}>
        <SBasePicker navigation={navigation} turn={props.state.turn} />
      </Show>
      <section
        class={[
          'col-start-1 h-full min-h-0 min-w-0 flex-col',
          {
            flex: !navigation.information() && !commandersOpen(),
            hidden: navigation.information() || commandersOpen(),
            'md:flex': !commandersOpen(),
            'row-start-2': !choosingBase(),
            'row-start-3': choosingBase(),
          },
        ]}
        aria-label="항해 지도"
      >
        <SChart
          clock={props.clock}
          state={navigation.detail()}
          system={navigation.browsedSystem()}
          focus={navigation.focus()}
          onNavigate={navigation.navigate}
          view={navigation.view()}
          selection={navigation.selected()}
          facility={facilities.facility()}
          facilityToLocate={facilities.facilityToLocate()}
          onColonyOverview={facilities.returnFromColonyMap}
          onFacilitySelect={facilities.selectFacility}
          onSelect={facilities.selectChartTarget}
          onOpen={navigation.openTarget}
          onHover={navigation.hoverTarget}
          onHomeRuptureEnd={props.onHomeRuptureEnd}
        />
      </section>
      <div
        id={inspectorId}
        ref={facilities.setInspector}
        class={[
          'col-start-1 h-full min-h-0 min-w-0 md:col-start-2 md:row-start-1 md:border-l md:border-line',
          {
            hidden: !navigation.information() || commandersOpen(),
            'md:block': desktopInformation() && !commandersOpen(),
            'md:hidden': !desktopInformation() || commandersOpen(),
            'row-start-2 md:row-span-2': !choosingBase(),
            'row-start-3 md:row-span-3': choosingBase(),
          },
        ]}
      >
        <SInspector
          monthDay={props.monthDay}
          state={navigation.detail()}
          selection={navigation.hovered() ?? navigation.selected()}
          facility={facilities.facility()}
          onColonyOverview={facilities.clearFacility}
          onFacilityLocate={
            navigation.previewPlanet() === undefined ? facilities.locateFacility : undefined
          }
          view={navigation.view()}
        />
      </div>
      <Show when={commandersOpen()}>
        <SCommanderRoster state={props.state} onOrder={props.onCommanderOrder} />
      </Show>
    </div>
  )
}
