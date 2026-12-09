import {BALANCE} from '../game/balance'
import {MODULES} from '../game/catalog'
import {type GameState, MODULE_IDS, type ModuleId} from '../game/types'

export interface ShipModuleSpan {
  readonly id: ModuleId
  readonly start: number
  readonly width: number
}

export interface ShipSection {
  readonly index: number
  readonly modules: readonly ShipModuleSpan[]
  readonly used: number
}

interface ShipDeckLayout {
  readonly sections: readonly ShipSection[]
  readonly unplaced: readonly ModuleId[]
}

interface EditableSection {
  readonly index: number
  readonly modules: ShipModuleSpan[]
  used: number
}

const STERN_FIRST: readonly ModuleId[] = ['warp', ...MODULE_IDS.filter((id) => id !== 'warp')]

const placeModule = (rings: readonly EditableSection[], id: ModuleId, space: number): boolean => {
  const whole = rings.find((ring) => BALANCE.moduleSectionSpace - ring.used >= space)
  // Construction uses pooled space, so a module can span rings when no single ring can hold it.
  const available = whole === undefined ? rings : [whole]
  let remaining = space
  for (const ring of available) {
    const width = Math.min(BALANCE.moduleSectionSpace - ring.used, remaining)
    if (width > 0) {
      ring.modules.push({id, start: ring.used, width})
      ring.used += width
      remaining -= width
    }
  }
  return remaining === 0
}

/** Projects the existing shared capacity onto rings in stern-to-bow order. */
export const shipDeckLayout = ({
  modules,
  sections,
}: Pick<GameState, 'modules' | 'sections'>): ShipDeckLayout => {
  const rings: EditableSection[] = Array.from({length: sections}, (_, index) => ({
    index,
    modules: [],
    used: 0,
  }))
  const unplaced: ModuleId[] = []
  for (const id of STERN_FIRST) {
    const count = modules[id]
    const {space} = MODULES[id]
    let installation = 0
    if (space > 0) {
      while (installation < count && placeModule(rings, id, space)) {
        installation += 1
      }
    }
    if (installation < count) {
      unplaced.push(id)
    }
  }
  return {sections: rings, unplaced}
}
