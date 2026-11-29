import {EFFECT_TOPICS, type EffectTopicId} from './effect-topics'
import {FACILITY_IDS, type FacilityId, MODULE_IDS, type ModuleId} from '../game/types'
import {COLONY_TOPICS, type ColonyTopicId} from './colony-basics'
import {EVENT_TOPICS, type EventTopicId} from './event-topics'
export interface FacilityLocation {
  readonly section: 'facilities'
  readonly kind: FacilityId
  readonly planet: string | null
  readonly building: string | null
}
export interface ColonyLocation {
  readonly section: 'colony'
  readonly topic: ColonyTopicId
}
export interface ModuleLocation {
  readonly section: 'modules'
  readonly kind: ModuleId | null
}
export interface EventLocation {
  readonly section: 'events'
  readonly topic: EventTopicId
}
export interface EffectLocation {
  readonly section: 'effects'
  readonly topic: EffectTopicId
}
export type EncyclopediaLocation =
  | FacilityLocation
  | ColonyLocation
  | EventLocation
  | EffectLocation
  | ModuleLocation
export interface FacilityLink {
  /** Facility definition to inspect. */
  readonly kind: FacilityId
  /** Colony containing the installed facility; omitted for a reference entry. */
  readonly planet?: string
  /** Installed facility identity; omitted for a reference entry. */
  readonly building?: string
}
export const facilityHref = (target: FacilityLink) => {
  const parameters = new URLSearchParams()
  if (target.planet !== undefined) {
    parameters.set('planet', target.planet)
  }
  if (target.building !== undefined) {
    parameters.set('building', target.building)
  }
  const query = parameters.toString()
  return `#/encyclopedia/facilities/${target.kind}${query ? `?${query}` : ''}`
}
export const encyclopediaHref = (location: EncyclopediaLocation): string => {
  if (location.section === 'modules') {
    return location.kind === null
      ? '#/encyclopedia/modules'
      : `#/encyclopedia/modules/${location.kind}`
  }
  if (location.section !== 'facilities') {
    return `#/encyclopedia/${location.section}/${location.topic}`
  }
  return facilityHref({
    building: location.building ?? undefined,
    kind: location.kind,
    planet: location.planet ?? undefined,
  })
}
const colonyTopic = (entry: string | undefined): ColonyTopicId => {
  switch (entry) {
    case 'water':
      return 'food'
    case 'fuel':
      return 'energy-source'
    case 'regeneration':
    case 'cycles':
      return 'natural-production'
    default:
      return COLONY_TOPICS.find((item) => item.id === entry)?.id ?? 'population'
  }
}
const referenceLocation = (
  section: string,
  entry: string | undefined,
): EncyclopediaLocation | null => {
  switch (section) {
    case 'modules':
      return {kind: MODULE_IDS.find((kind) => kind === entry) ?? null, section}
    case 'effects':
      return {section, topic: EFFECT_TOPICS.find((topic) => topic.id === entry)?.id ?? 'overview'}
    case 'events':
      return {section, topic: EVENT_TOPICS.find((topic) => topic.id === entry)?.id ?? 'overview'}
    case 'colony':
      return entry === 'buffs-debuffs'
        ? {section: 'effects', topic: 'overview'}
        : {section, topic: colonyTopic(entry)}
    default:
      return null
  }
}
export const parseEncyclopediaLocation = (hash: string): EncyclopediaLocation | null => {
  const [path, query = ''] = hash.split('?')
  const segments = path.split('/')
  const legacy = segments[1] === 'facilities'
  if (!legacy && segments[1] !== 'encyclopedia') {
    return null
  }
  const section = legacy ? 'facilities' : (segments[2] ?? 'facilities')
  const entry = legacy ? segments[2] : segments[3]
  if (section !== 'facilities') {
    return referenceLocation(section, entry)
  }
  if (entry === 'habitat' || entry === 'academy') {
    return {section: 'colony', topic: entry === 'habitat' ? 'habitat' : 'crew'}
  }
  if (entry === 'recycler' || entry === 'regenerator') {
    return {
      section: 'colony',
      topic: entry === 'recycler' ? 'recycling' : 'exhaustible-natural-production',
    }
  }
  const parameters = new URLSearchParams(query)
  const kind = entry === 'extractor' ? 'farm' : entry
  return {
    building: parameters.get('building'),
    kind: kind === 'refinery' ? 'generator' : (FACILITY_IDS.find((id) => id === kind) ?? 'farm'),
    planet: parameters.get('planet'),
    section,
  }
}
