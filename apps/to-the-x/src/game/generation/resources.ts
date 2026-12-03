import {SETTINGS} from '../settings/current'
import type {NaturalFood, PlanetFormation, SourceResources, Star} from '../types'

/** Game units and abundance knobs, independent of orbital and stellar generation. */
export const RESOURCE_BALANCE = SETTINGS.generation.resources
const ACCESSIBILITY: Readonly<
  Record<PlanetFormation['kind'], {readonly metal: number; readonly 'energy-source': number}>
> = SETTINGS.generation.accessibility
const MODEL = SETTINGS.generation.resourceModel
export interface ResourceGeneration {
  /** Physical planet data, in Earth masses/radii and AU. */
  readonly formation: PlanetFormation
  /** Host composition and snow-line reference. */
  readonly star: Star
  /** Suitability for the current species, from zero to one. */
  readonly habitat: number
  /** Planet-local resource stream; never the orbit or turn-event stream. */
  readonly random: () => number
  /** Developer balance preset; omission uses the current resource model. */
  readonly balance?: typeof RESOURCE_BALANCE
}
export interface GeneratedResources {
  readonly deposits: SourceResources
  readonly naturalFood: NaturalFood
  readonly regeneration: number
}
/** Accessible reservoirs, not total planetary mass or a prediction of alien life. */
export const generateResources = (options: ResourceGeneration): GeneratedResources => {
  const {formation, habitat, star, random, balance = RESOURCE_BALANCE} = options
  const accessibility = ACCESSIBILITY[formation.kind]
  const solid = accessibility.metal > 0
  const area = (formation.radius ** 2) ** MODEL.areaExponent
  const metals = MODEL.metallicityBase ** (star.metallicity * MODEL.metallicityExponent)
  const richness = () => {
    const concentration = balance.richnessFloor + random() * balance.richnessSpread
    const rich = random() < balance.richProbability ? balance.richMultiplier : 1
    return concentration * rich
  }
  const oreRichness = richness()
  const sourceRichness = richness()
  const biosphere = random() < balance.biosphereChance
  const foodRichness = balance.richnessFloor + random() * balance.richnessSpread
  const metal = Math.round(
    balance.metalPerArea * area * metals * accessibility.metal * oreRichness * balance.scale.metal,
  )
  const retention =
    formation.orbit >= star.snowLine
      ? 1
      : Math.min(1, MODEL.referenceTemperature / formation.temperature)
  const energySource = Math.round(
    balance.sourcePerMass *
      formation.mass ** MODEL.massExponent *
      accessibility['energy-source'] *
      retention *
      sourceRichness *
      balance.scale['energy-source'],
  )
  const capacity =
    solid && habitat > MODEL.minimumHabitat && biosphere
      ? Math.round(balance.foodPerArea * area * habitat * foodRichness * balance.scale.food)
      : 0
  return {
    deposits: {
      'energy-source': energySource,
      food: capacity,
      metal,
      // Kept only for compatibility with the prototype's undesigned rare resource.
      rare: 0,
    },
    naturalFood: {
      capacity,
      minimum: Math.min(
        capacity,
        Math.ceil((capacity * balance.minimumRatio) / Math.max(MODEL.habitatFloor, habitat) ** 2),
      ),
    },
    regeneration: capacity > 0 ? Math.max(1, Math.round(capacity * balance.growthRatio)) : 0,
  }
}
