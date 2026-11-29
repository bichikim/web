import {createDemoDocument, type PuppetDocument} from '@winter-love/puppet/player'

const maximum = 10
const meshShift = {x: 1200, y: 1500}
export const controls = [
  'body-x',
  'body-y',
  'body-z',
  'arm-left-shoulder',
  'arm-right-elbow',
  'breath',
].map((target) => ({offset: 0, scale: 1, source: target, target}))

export const createDocument = (): PuppetDocument => {
  const demo = createDemoDocument()
  const part = demo.parts[0]!
  const vertices = part.mesh.vertices.map(
    (value, index) => value + (index % 2 === 0 ? meshShift.x : meshShift.y),
  )
  return {
    format: demo.format,
    motions: [],
    parameterBindings: [
      {
        id: 'surface',
        keyforms: [-maximum, 0, maximum].flatMap((x) =>
          [-1, 0, 1].map((y) => ({
            parts: [
              {
                partId: part.id,
                vertices: vertices.map((value, index) => value + (index % 2 === 0 ? x : y)),
              },
            ],
            values: [x, y] as const,
          })),
        ),
        parameterIds: ['body-x', 'cloth-sway'],
        targetPartIds: [part.id],
      },
    ],
    parameters: [
      ...controls.map(({target}) => ({
        defaultValue: 0,
        id: target,
        maximum,
        minimum: -maximum,
        name: target,
      })),
      {defaultValue: 0, id: 'cloth-sway', maximum: 1, minimum: -1, name: 'cloth-sway'},
    ],
    parts: [{...part, mesh: {...part.mesh, vertices}}],
    physics: {
      pendulums: [
        {
          damping: 10,
          gravity: 20,
          id: 'sleeve',
          inputParameterId: 'body-x',
          inputScale: 0.1,
          length: 1,
          outputMode: 'lag',
          outputParameterId: 'cloth-sway',
          outputScale: 1,
        },
      ],
    },
    version: demo.version,
    viewport: {height: 6000, width: 4800},
  }
}

const solidTexture = (fill: string) => ({
  height: 1,
  src: `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"><path fill="${fill}" d="M0 0H1V1H0Z"/></svg>`)}`,
  width: 1,
})

/** Two opaque overlapping parts whose geometry and paint order are constant across X/Y. */
export const createOcclusionDocument = (): PuppetDocument => {
  const base = createDocument()
  const lastCorner = 3
  const size = 400
  const end = {x: meshShift.x + size, y: meshShift.y + size}
  const mesh = {
    indices: [0, 1, 2, 0, 2, lastCorner],
    uvs: [0, 0, 1, 0, 1, 1, 0, 1],
    vertices: [meshShift.x, meshShift.y, end.x, meshShift.y, end.x, end.y, meshShift.x, end.y],
  }

  return {
    ...base,
    parameterBindings: [
      {
        id: 'clothing-opacity',
        keyforms: (
          [
            [0, 0],
            [1, 0],
            [0, 1],
          ] as const
        ).map((values) => ({
          parts: [{partId: 'skirt', properties: {opacity: 1}, vertices: []}],
          values,
        })),
        parameterIds: ['body-x', 'body-y'],
        targetPartIds: ['skirt'],
      },
    ],
    parts: [
      {id: 'leg', mesh, texture: solidTexture('#ff0000')},
      {id: 'skirt', mesh, properties: {drawOrder: 500}, texture: solidTexture('#0000ff')},
    ],
    physics: undefined,
  }
}
