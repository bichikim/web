export const NODE_IDS = [
  'metal-ore',
  'metal',
  'alloy',
  'food-source',
  'food',
  'energy-source',
  'starlight',
  'energy',
  'consumables',
  'population',
  'crew',
  'worker',
  'researcher',
  'rare',
] as const
export type ResourceNode = (typeof NODE_IDS)[number]
