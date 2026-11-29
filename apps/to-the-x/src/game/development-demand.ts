import {SETTINGS} from './settings/current'
/** Output remains linear; concentration carries increasing investment and operating costs. */
export const developmentDemand = (tier: number) => {
  const steps = Math.max(0, tier - 1)
  return {
    consumables:
      (SETTINGS.development.supplyGrowth ** steps - 1) / SETTINGS.development.supplyDivisor,
    energy: SETTINGS.development.energyGrowth ** steps,
    materials: SETTINGS.development.materialGrowth ** steps,
  }
}
