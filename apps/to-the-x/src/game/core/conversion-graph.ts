import {CONVERSIONS, NODE_IDS, PROFESSIONS, type ResourceNode, RESOURCES} from './resources'
const alias = (id: string) => `node_${id.replaceAll('-', '_')}`
const materialEdges = (focus: ResourceNode) => {
  const pairs = Object.values(CONVERSIONS).flatMap((conversion) =>
    Object.keys(conversion.inputs)
      .filter((from) => from !== 'energy')
      .flatMap((from) =>
        Object.keys(conversion.outputs)
          .filter((to) => from !== to)
          .map((to) => [from, to] as const),
      ),
  )
  const edges = pairs.filter(([from, to]) =>
    focus === 'energy' ? to === focus : from === focus || to === focus,
  )
  const included = new Set([focus as string, ...edges.flat()])
  for (let count = 0; count < NODE_IDS.length; count += 1) {
    const upstream = pairs.filter(([from, to]) => included.has(to) && !included.has(from))
    upstream.forEach(([from]) => included.add(from))
    edges.push(...upstream)
  }
  return edges
}
/** Derives linked resource graphs from the production rules, including upstream source materials. */
export const conversionGraph = (focus: ResourceNode): string => {
  const population = focus === 'population' || PROFESSIONS.some((id) => id === focus)
  const training = PROFESSIONS.flatMap((to) => [
    ['population', to],
    ...PROFESSIONS.filter((from) => from !== to).map((from) => [from, to]),
  ])
  const edges = [
    ...new Map(
      (population ? training : materialEdges(focus)).map(([from, to]) => [
        `${from}:${to}`,
        [from, to] as const,
      ]),
    ).values(),
  ]
  const nodes = NODE_IDS.filter(
    (id) =>
      RESOURCES[id].enabled &&
      (id === focus || edges.some(([from, to]) => from === id || to === id)),
  )
  const description = edges
    .map(([from, to]) =>
      [RESOURCES[from as ResourceNode].name, '에서 ', RESOURCES[to as ResourceNode].name].join(''),
    )
    .join(', ')
  return [
    'flowchart LR',
    `  accTitle: ${RESOURCES[focus].name} 변형 경로`,
    `  accDescr: ${description}.`,
    ...(['source', 'processed'] as const)
      .filter((stage) => nodes.some((id) => RESOURCES[id].stage === stage))
      .flatMap((stage) => [
        `  subgraph ${stage}["${stage === 'source' ? '원천 자원' : '생산된 자원'}"]`,
        ...nodes
          .filter((id) => RESOURCES[id].stage === stage)
          .map((id) => `    ${alias(id)}["${RESOURCES[id].name}"]`),
        '  end',
      ]),
    ...edges.map(([from, to]) => `  ${alias(from)} --> ${alias(to)}`),
    ...nodes.map((id) => `  click ${alias(id)} href "${RESOURCES[id].topic}.md"`),
  ].join('\n')
}
