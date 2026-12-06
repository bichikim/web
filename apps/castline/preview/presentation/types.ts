import {type Duel, type PhasePacket, type Side} from '../duel/types'

export interface DuelStage {
  dispose(): void
  play(packet: PhasePacket): Promise<void>
  reset(duel: Duel): void
  setCamera(view: 'arena' | 'battle'): void
  setCinema(enable: boolean): void
  setPerspective(side: Side): void
}
