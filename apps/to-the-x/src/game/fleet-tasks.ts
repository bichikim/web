import {type ActiveTask, activeTasks} from './active-tasks'
import {mothershipFleet, mothershipId, selectMothership} from './mothership-fleet'
import type {GameState} from './types'
import {isSharedTask} from './is-shared-task'
export interface FleetTask extends ActiveTask {
  readonly ship: string
}
export const fleetTasks = (state: GameState): readonly FleetTask[] => {
  const reference = mothershipId(state)
  return mothershipFleet(state).flatMap((ship) =>
    activeTasks(selectMothership(state, ship.shipId)!)
      .filter((task) => ship.shipId === reference || !isSharedTask(task.id))
      .map((task) => ({
        ...task,
        blocks: ship.shipId === reference ? task.blocks : [ship.shipName, ...task.blocks],
        ship: ship.shipId,
      })),
  )
}
