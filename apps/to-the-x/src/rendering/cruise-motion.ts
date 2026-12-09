import {cruiseDistance} from '../game/cruise-distance'
import type {Container} from 'pixi.js'
import {cruiseFraction, type CruiseWindow} from '../game/journey-time'

interface Point {
  readonly x: number
  readonly y: number
}

export const cruiseMotion = (
  window: CruiseWindow,
  delta: Point,
  travel: number,
  objects: readonly (Container | null | undefined)[],
) => {
  const moving = objects.flatMap((object) =>
    object === null || object === undefined ? [] : [{object, x: object.x, y: object.y}],
  )
  const dx = delta.x * travel
  const dy = delta.y * travel
  return (now: number): boolean => {
    const fraction = cruiseFraction(window, now)
    for (const {object, x, y} of moving) {
      object.position.set(x + dx * fraction, y + dy * fraction)
    }
    return fraction < 1
  }
}

type ShipPathPoint = Point & {readonly planet: Point}
export const shipTravelPath = (
  origin: ShipPathPoint,
  destination: ShipPathPoint | undefined,
  remaining: number,
  anchors: {readonly from: Point; readonly to: Point},
) => {
  const target = destination ?? origin
  const distance = destination === undefined ? 0 : cruiseDistance(origin.planet, target.planet)
  const progress = distance > 0 ? Math.max(0, Math.min(1, 1 - remaining / distance)) : 0
  const delta = {x: anchors.to.x - anchors.from.x, y: anchors.to.y - anchors.from.y}
  return {
    advance: (step: number) => (distance > 0 ? Math.min(1 - progress, step / distance) : 0),
    delta,
    x: anchors.from.x + delta.x * progress,
    y: anchors.from.y + delta.y * progress,
  }
}
