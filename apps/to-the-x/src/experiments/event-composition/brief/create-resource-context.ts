import {
  type Conversion,
  CONVERSIONS,
  NODE_IDS,
  PROFESSIONS,
  type ResourceAmounts,
  RESOURCES,
  trainingConversion,
} from '../../../game/core/resources'
import {POPULATION_SCALE} from '../../../game/core/population-scale'
import type {EffectContext} from '../../../game/events/effect-contract'
import researchDocumentation from '../../../game/events/research-resource.md?raw'
import {createResourceHoldings} from './create-resource-holdings'
import {createPopulationContext} from './create-population-context'
import type {
  NamedResourceAmount,
  OfferedOutcome,
  ResourceContext,
  ResourceConversion,
  ResourceMeaning,
} from './types'

const documents = import.meta.glob<string>('../../../content/encyclopedia/colony/*.md', {
  eager: true,
  import: 'default',
  query: '?raw',
})
const readDocument = (id: string): string => {
  const content = documents[`../../../content/encyclopedia/colony/${id}.md`]
  if (content === undefined) {
    throw new Error(`Missing resource documentation: ${id}`)
  }
  return content
}
const namedAmounts = (amounts: ResourceAmounts): readonly NamedResourceAmount[] =>
  NODE_IDS.flatMap((id) => {
    const amount = amounts[id]
    return amount === undefined ? [] : [{amount, id, name: RESOURCES[id].name}]
  })
const describeConversion = (id: string, conversion: Conversion): ResourceConversion => ({
  facility: conversion.facility,
  id,
  inputs: namedAmounts(conversion.inputs),
  outputs: namedAmounts(conversion.outputs),
  turns: conversion.turns,
})

export const createResourceContext = (
  context: EffectContext,
  outcomes: readonly OfferedOutcome[],
): ResourceContext => {
  const targets = new Set(
    outcomes.flatMap((outcome) => outcome.effects.map((effect) => effect.target)),
  )
  const quantities = context.world.quantities.filter(
    (quantity) => targets.has(quantity.id) && quantity.kind !== 'resolution',
  )
  const resources = NODE_IDS.filter(
    (id) => RESOURCES[id].enabled && quantities.some((quantity) => quantity.resource === id),
  )
  const holdings = createResourceHoldings(quantities, context.world.locations)
  const definitions: readonly ResourceMeaning[] = [
    ...resources.map((id) => ({
      documentation: readDocument(RESOURCES[id].topic),
      id,
      name: RESOURCES[id].name,
      origin: RESOURCES[id].origin,
      populationScale: RESOURCES[id].origin === 'population' ? POPULATION_SCALE : null,
      stage: RESOURCES[id].stage,
      targets: quantities
        .filter((quantity) => quantity.resource === id)
        .map((quantity) => quantity.id),
    })),
    ...(quantities.some((quantity) => quantity.kind === 'research')
      ? [
          {
            documentation: researchDocumentation,
            id: 'research' as const,
            name: '연구',
            origin: 'knowledge' as const,
            populationScale: null,
            stage: 'progress' as const,
            targets: quantities
              .filter((quantity) => quantity.kind === 'research')
              .map((quantity) => quantity.id),
          },
        ]
      : []),
  ]
  const population = definitions.some((definition) => definition.origin === 'population')
  const paths: readonly {readonly id: string; readonly conversion: Conversion}[] = Object.entries(
    CONVERSIONS,
  ).map(([id, conversion]) => ({conversion, id}))
  const conversions = [
    ...paths
      .filter(({conversion}) =>
        resources.some(
          (id) => conversion.inputs[id] !== undefined || conversion.outputs[id] !== undefined,
        ),
      )
      .map(({id, conversion}) => describeConversion(id, conversion)),
    ...(population
      ? PROFESSIONS.map((profession) =>
          describeConversion(`train:${profession}`, trainingConversion('population', profession)),
        )
      : []),
  ]
  const related =
    definitions.length === 0
      ? []
      : [
          'resource-state',
          ...(population
            ? ['facility-workforce', ...PROFESSIONS.map((id) => RESOURCES[id].topic)]
            : []),
        ]
  return {
    conversions,
    definitions,
    holdings,
    population: createPopulationContext(holdings, outcomes),
    relatedDocuments: related.map((id) => ({content: readDocument(id), id})),
  }
}
