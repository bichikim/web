/* eslint-disable no-magic-numbers -- Dimensions in scene units. */

export const zoneDistance = 6.2
export const slotNames = ['center', 'front', 'right', 'back', 'left']
export const slotRadius = 0.83

const slotDistance = 1.74

const opponentSlots = {
  back: [slotDistance, 0],
  center: [0, 0],
  front: [-slotDistance, 0],
  left: [0, slotDistance],
  right: [0, -slotDistance],
}

export function slotPosition(side, slot) {
  const sign = side === 'opponent' ? 1 : -1
  const [x, z] = opponentSlots[slot]
  return [sign * (zoneDistance + x), sign * z]
}
