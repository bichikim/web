import {EFFECT_TOPICS} from './effect-topics'
import {FACILITY_IDS, MODULE_IDS} from '../game/types'
import {COLONY_TOPICS} from './colony-basics'
import {EVENT_TOPICS} from './event-topics'
import {encyclopediaHref, facilityHref, parseEncyclopediaLocation} from './encyclopedia-location'
export interface ResolveEncyclopediaLinkOptions {
  /** Source document path relative to the encyclopedia directory, including its .md extension. */
  readonly source: string
  /** Markdown link destination; relative documents, application routes and web/mail links are supported. */
  readonly url: string
}
const MARKDOWN_EXTENSION = '.md'
const ORIGIN = 'https://encyclopedia.invalid'
/** Resolves supported destinations; unknown documents and unsupported URLs return null. */
export const resolveEncyclopediaLink = (options: ResolveEncyclopediaLinkOptions): string | null => {
  if (options.url.startsWith('#/')) {
    const location = parseEncyclopediaLocation(options.url)
    return location === null ? null : encyclopediaHref(location)
  }
  let target: URL
  try {
    target = new URL(options.url, `${ORIGIN}/${options.source}`)
  } catch {
    return null
  }
  if (target.origin !== ORIGIN) {
    return ['https:', 'http:', 'mailto:'].includes(target.protocol) ? target.href : null
  }
  const [section, filename, extra] = target.pathname.slice(1).split('/')
  if (extra !== undefined || filename?.endsWith(MARKDOWN_EXTENSION) !== true) {
    return null
  }
  const id = filename.slice(0, -MARKDOWN_EXTENSION.length)
  return documentHref(section, id)
}

const documentHref = (section: string, id: string): string | null => {
  switch (section) {
    case 'modules': {
      if (id === 'overview') {
        return encyclopediaHref({kind: null, section: 'modules'})
      }
      const kind = MODULE_IDS.find((entry) => entry === id)
      return kind === undefined ? null : encyclopediaHref({kind, section: 'modules'})
    }
    case 'effects': {
      const entry = EFFECT_TOPICS.find((topic) => topic.id === id)
      return entry === undefined ? null : encyclopediaHref({section: 'effects', topic: entry.id})
    }
    case 'events': {
      const entry = EVENT_TOPICS.find((topic) => topic.id === id)
      return entry === undefined ? null : encyclopediaHref({section: 'events', topic: entry.id})
    }
    case 'colony': {
      if (id === 'buffs-debuffs') {
        return encyclopediaHref({section: 'effects', topic: 'overview'})
      }
      const entryId = id === 'water' ? 'food' : id
      const entry = COLONY_TOPICS.find((topic) => topic.id === entryId)
      return entry === undefined ? null : encyclopediaHref({section: 'colony', topic: entry.id})
    }
    case 'facilities': {
      const kind = FACILITY_IDS.find((entry) => entry === id)
      return kind === undefined ? null : facilityHref({kind})
    }
    default:
      return null
  }
}
