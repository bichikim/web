/** @vitest-environment node */
import {createRequire} from 'node:module'
import {afterEach, expect, test, vi} from 'vitest'
import {createDemoDocument, createEmptyDocument, parseDocumentBlob, serializeDocument} from '..'
import type {PuppetDocument, PuppetSceneNode} from '../document'
import type {PoffoComplexityLimits} from '../poffo-file/types'
import {createSkinDocument} from '../../deformation/__tests__/fixtures/skin'
import {createSkinBinding} from '../../deformation/skinning'
import {encodeWav} from '../audio/__tests__/support/encode-wav'

const png =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAACXBIWXMAAAABAAAAAQBPJcTW' +
  'AAAAEElEQVR4nGP8wwACLGCSAQANBAECv1AVswAAAABJRU5ErkJggg=='
const webp = 'data:image/webp;base64,UklGRhwAAABXRUJQVlA4TA8AAAAvAUAAAAcQ5Y/+ByKi/wEA'
const textureDocument = (first: string, next = first) => {
  const document = createDemoDocument()
  return {
    ...document,
    parts: document.parts.map((part, index) => ({
      ...part,
      texture: {height: 1, src: index === 0 ? first : next, width: 1},
    })),
  }
}
const textureLimits = {sectionBytes: 100_000, texture: {edge: 2, pixels: 4}, totalBytes: 200_000}

const wav = (sample: number) => {
  const bytes = encodeWav({channels: [[sample]], sampleRate: 8000})
  return {
    length: bytes.length,
    src: `data:audio/wav;base64,${Buffer.from(bytes).toString('base64')}`,
  }
}

const motionDocument = (...sounds: string[]) => ({
  ...createEmptyDocument(),
  motions: sounds.map((src, index) => ({
    duration: 1,
    id: `motion-${index}`,
    sound: {src},
    tracks: [],
  })),
})

test('should reject remote motion sound URLs before returning the document', async () => {
  const limits = {sectionBytes: 2000, sound: {assetBytes: 100, totalBytes: 100}, totalBytes: 4000}
  const source = new Blob([serializeDocument(motionDocument('https://assets.example/voice.wav'))])
  expect(await parseDocumentBlob({limits, source})).toEqual({
    error: {code: 'invalid-sound'},
    ok: false,
  })
  expect(await parseDocumentBlob({source})).toMatchObject({ok: true})
})

test('should enforce embedded WAV limits per file and across distinct sounds in native imports', async () => {
  const {serializePoffoDocument} = await import('../serialize-poffo-document')
  const first = wav(0)
  const second = wav(0.5)
  const limits = {
    sectionBytes: 2000,
    sound: {assetBytes: first.length, totalBytes: first.length},
    totalBytes: 4000,
  }
  const shared = await serializePoffoDocument(motionDocument(first.src, first.src))
  const distinct = await serializePoffoDocument(motionDocument(first.src, second.src))
  const tooLarge = {...limits, sound: {...limits.sound, assetBytes: first.length - 1}}

  expect(await parseDocumentBlob({limits, source: shared})).toMatchObject({ok: true})
  expect(await parseDocumentBlob({limits: tooLarge, source: shared})).toEqual({
    error: {code: 'invalid-sound'},
    ok: false,
  })
  expect(await parseDocumentBlob({limits, source: distinct})).toEqual({
    error: {code: 'invalid-sound'},
    ok: false,
  })
})

test('should reject embedded bytes with a WAV media type but no WAV header', async () => {
  const limits = {sectionBytes: 2000, sound: {assetBytes: 100, totalBytes: 100}, totalBytes: 4000}
  const document = motionDocument('data:audio/wav;base64,AAEC')
  expect(
    await parseDocumentBlob({limits, source: new Blob([serializeDocument(document)])}),
  ).toEqual({
    error: {code: 'invalid-sound'},
    ok: false,
  })
})

test.each([png, webp])(
  'should use the embedded image edge rather than document metadata',
  async (image) => {
    const limits = {...textureLimits, texture: {...textureLimits.texture, edge: 1}}
    const source = new Blob([serializeDocument(textureDocument(image))], {type: 'application/json'})
    expect(await parseDocumentBlob({limits, source})).toEqual({
      error: {code: 'invalid-texture'},
      ok: false,
    })
  },
)

test.each([false, true])(
  'should bound unique decoded native textures with binaryTextures=%s',
  async (binaryTextures) => {
    const {serializePoffoDocument} = await import('../serialize-poffo-document')
    const shared = await serializePoffoDocument(textureDocument(png))
    const separate = await serializePoffoDocument(textureDocument(png, webp))
    const options = {binaryTextures, limits: textureLimits}
    expect(await parseDocumentBlob({...options, source: shared})).toMatchObject({ok: true})
    expect(await parseDocumentBlob({...options, source: separate})).toEqual({
      error: {code: 'invalid-texture'},
      ok: false,
    })
  },
)

test('should require an embedded texture with readable dimensions when pixels are limited', async () => {
  const document = textureDocument('https://assets.example/character.png')
  const source = new Blob([serializeDocument(document)], {type: 'application/json'})
  expect(await parseDocumentBlob({limits: textureLimits, source})).toEqual({
    error: {code: 'invalid-texture'},
    ok: false,
  })
})

test('should bound nested mask sources across part and offscreen group plans', async () => {
  const document = createDemoDocument()
  const [shape, middle, leaf] = document.parts
  const source = new Blob([
    serializeDocument({
      ...document,
      parts: [
        {...shape!, properties: {clippingMaskIds: [middle!.id, leaf!.id]}},
        {...middle!, properties: {clippingMaskIds: [leaf!.id]}},
        {...leaf!, properties: {...leaf!.properties, clippingMaskIds: []}},
      ],
      scene: {
        roots: [
          {
            children: document.scene!.roots,
            id: 'mask-group',
            kind: 'group',
            locked: false,
            name: 'Masked group',
            properties: {clippingMaskIds: [shape!.id], offscreen: true},
            visible: true,
          },
        ],
      },
    }),
  ])
  const limits = {masks: {depth: 3, sources: 8}, sectionBytes: 100_000, totalBytes: 200_000}

  expect(await parseDocumentBlob({limits, source})).toMatchObject({ok: true})
  const tooDeep = {depth: 2, sources: 8}
  const tooMany = {depth: 3, sources: 7}
  const results = await Promise.all([
    parseDocumentBlob({limits: {...limits, masks: tooDeep}, source}),
    parseDocumentBlob({limits: {...limits, masks: tooMany}, source}),
    parseDocumentBlob({limits: {...limits, masks: {...limits.masks, viewportEdge: 1}}, source}),
  ])
  expect(results).toEqual([
    {error: {code: 'invalid-mask'}, ok: false},
    {error: {code: 'invalid-mask'}, ok: false},
    {error: {code: 'invalid-mask'}, ok: false},
  ])
})

test('should apply imported complexity limits to both JSON and native documents', async () => {
  const {serializePoffoDocument} = await import('../serialize-poffo-document')
  const document = createDemoDocument()
  const limits = {
    complexity: {
      indices: 4096,
      keyframes: 512,
      motions: 32,
      offscreenLayers: 32,
      parameters: 1024,
      parts: 32,
      sceneDepth: 16,
      sceneNodes: 64,
      tracks: 128,
      trianglesPerPart: 512,
      vertices: 1024,
    },
    sectionBytes: 100_000,
    totalBytes: 200_000,
  }
  const json = new Blob([serializeDocument(document)], {type: 'application/json'})
  const packed = await serializePoffoDocument(document)
  expect(await parseDocumentBlob({limits, source: packed})).toMatchObject({ok: true})
  await expect(
    parseDocumentBlob({
      limits: {...limits, complexity: {...limits.complexity, trianglesPerPart: 1}},
      source: packed,
    }),
  ).resolves.toEqual({error: {code: 'invalid-document'}, ok: false})
  await expect(
    parseDocumentBlob({
      limits: {...limits, complexity: {...limits.complexity, sceneDepth: 1}},
      source: json,
    }),
  ).resolves.toEqual({error: {code: 'invalid-document'}, ok: false})
})

test('should bound keyframes across motion tracks before preparing a document', async () => {
  const document = createDemoDocument()
  const count = document.motions
    .flatMap((motion) => motion.tracks)
    .reduce((total, track) => total + track.keyframes.length, 0)
  expect(count).toBeGreaterThan(0)
  const source = new Blob([serializeDocument(document)], {type: 'application/json'})
  const complexity = {
    indices: 4096,
    keyframes: count,
    motions: 32,
    offscreenLayers: 32,
    parameters: 1024,
    parts: 32,
    sceneDepth: 16,
    sceneNodes: 64,
    tracks: 128,
    trianglesPerPart: 512,
    vertices: 1024,
  }
  const limits = {complexity, sectionBytes: 100_000, totalBytes: 200_000}
  await expect(parseDocumentBlob({limits, source})).resolves.toMatchObject({ok: true})
  await expect(
    parseDocumentBlob({
      limits: {...limits, complexity: {...complexity, keyframes: count - 1}},
      source,
    }),
  ).resolves.toEqual({error: {code: 'invalid-document'}, ok: false})
})

test('should enforce the parameter definition budget for JSON and packed imports', async () => {
  const {serializePoffoDocument} = await import('../serialize-poffo-document')
  const document = {
    ...createEmptyDocument(),
    parameters: ['turn', 'tilt'].map((id) => ({
      defaultValue: 0,
      id,
      maximum: 1,
      minimum: -1,
      name: id,
    })),
  }
  const complexity = {
    indices: 4096,
    keyframes: 512,
    motions: 32,
    offscreenLayers: 32,
    parameters: 2,
    parts: 32,
    sceneDepth: 16,
    sceneNodes: 64,
    tracks: 128,
    trianglesPerPart: 512,
    vertices: 1024,
  }
  const limits = {complexity, sectionBytes: 100_000, totalBytes: 200_000}
  const json = new Blob([serializeDocument(document)], {type: 'application/json'})
  const packed = await serializePoffoDocument(document)

  await Promise.all(
    [json, packed].map(async (source) => {
      const [withinBudget, overBudget] = await Promise.all([
        parseDocumentBlob({limits, source}),
        parseDocumentBlob({
          limits: {...limits, complexity: {...complexity, parameters: 1}},
          source,
        }),
      ])
      expect(withinBudget).toMatchObject({ok: true})
      expect(overBudget).toEqual({error: {code: 'invalid-document'}, ok: false})
    }),
  )
})

test.each(['JSON', 'packed'])(
  'should enforce aggregate hit area budgets for %s imports',
  async (format) => {
    const {serializePoffoDocument} = await import('../serialize-poffo-document')
    const demo = createDemoDocument()
    const partIds = demo.parts.slice(0, 2).map(({id}) => id)
    const hitAreas = [
      {id: 'left', partIds},
      {id: 'right', partIds},
    ]
    const document = {...demo, hitAreas}
    const textUnits = hitAreas
      .flatMap(({id, partIds}) => [id, ...partIds])
      .reduce((total, id) => total + id.length, 0)
    const complexity = {
      hitAreaPartReferences: 4,
      hitAreas: 2,
      hitAreaTextUnits: textUnits,
      indices: 4096,
      keyframes: 512,
      motions: 32,
      offscreenLayers: 32,
      parameters: 1024,
      parts: 32,
      sceneDepth: 16,
      sceneNodes: 64,
      tracks: 128,
      trianglesPerPart: 512,
      vertices: 1024,
    }
    const limits = {complexity, sectionBytes: 100_000, totalBytes: 200_000}
    const source =
      format === 'JSON'
        ? new Blob([serializeDocument(document)], {type: 'application/json'})
        : await serializePoffoDocument(document)

    await expect(parseDocumentBlob({limits, source})).resolves.toMatchObject({
      document: {hitAreas},
      ok: true,
    })
    await Promise.all(
      [{hitAreas: 1}, {hitAreaPartReferences: 3}, {hitAreaTextUnits: textUnits - 1}].map(
        async (budget) => {
          await expect(
            parseDocumentBlob({
              limits: {...limits, complexity: {...complexity, ...budget}},
              source,
            }),
          ).resolves.toEqual({error: {code: 'invalid-document'}, ok: false})
        },
      ),
    )
  },
)

const importComplexity = {
  indices: 4096,
  keyframes: 512,
  motions: 32,
  offscreenLayers: 32,
  parameters: 1024,
  parts: 32,
  sceneDepth: 16,
  sceneNodes: 64,
  tracks: 128,
  trianglesPerPart: 512,
  vertices: 1024,
}

const parseBoundedImport = async (document: PuppetDocument, format: string) => {
  const {serializePoffoDocument} = await import('../serialize-poffo-document')
  const source =
    format === 'JSON'
      ? new Blob([serializeDocument(document)], {type: 'application/json'})
      : await serializePoffoDocument(document)
  return (budget: Partial<PoffoComplexityLimits>) =>
    parseDocumentBlob({
      limits: {
        complexity: {...importComplexity, ...budget},
        sectionBytes: 100_000,
        totalBytes: 200_000,
      },
      source,
    })
}

test.each(['JSON', 'packed'])(
  'should bound combined property names and string values in %s imports',
  async (format) => {
    const editorNotes = {summary: '메모', title: '한글'}
    const document = {...createEmptyDocument(), editorNotes}
    const parse = await parseBoundedImport(document, format)
    const structure = {containers: 64, depth: 16, entries: 128, textUnits: 125}

    await expect(parse({structure})).resolves.toMatchObject({document: {editorNotes}, ok: true})
    await expect(parse({structure: {...structure, textUnits: 124}})).resolves.toEqual({
      error: {code: 'invalid-document'},
      ok: false,
    })
  },
)

test.each(['JSON', 'packed'])(
  'should exclude referenced media while counting data URLs in metadata in %s imports',
  async (format) => {
    const document = {...textureDocument(png, webp), motions: motionDocument(wav(0.5).src).motions}
    const documentWithNote = {...document, note: png}
    const parse = await parseBoundedImport(document, format)
    const parseWithNote = await parseBoundedImport(documentWithNote, format)
    const structure = {containers: 512, depth: 32, entries: 8192, textUnits: 1160}

    await expect(parse({structure})).resolves.toMatchObject({ok: true})
    await expect(parseWithNote({structure})).resolves.toEqual({
      error: {code: 'invalid-document'},
      ok: false,
    })
  },
)

test.each(['JSON', 'packed'])(
  'should bound document structure including optional metadata in %s imports',
  async (format) => {
    const empty = createEmptyDocument()
    const metadata = {labels: ['draft', 'note'], source: {kind: 'editor'}}
    const viewport = {...empty.viewport, editor: {snap: {grid: true}}}
    const document = {...empty, metadata, viewport}
    const parse = await parseBoundedImport(document, format)
    const structure = {containers: 13, depth: 4, entries: 20}

    await expect(parse({structure})).resolves.toMatchObject({
      document: {metadata, viewport},
      ok: true,
    })
    await Promise.all(
      [{containers: 12}, {depth: 3}, {entries: 19}].map((exceeded) =>
        expect(parse({structure: {...structure, ...exceeded}})).resolves.toEqual({
          error: {code: 'invalid-document'},
          ok: false,
        }),
      ),
    )
  },
)

const invalidDocument = {error: {code: 'invalid-document'}, ok: false}

test.each(['JSON', 'packed'])(
  'should bound PSD paths across parts in %s imports',
  async (format) => {
    const demo = createDemoDocument()
    const paths = [
      ['몸', '왼팔'],
      ['눈', '🌟'],
    ]
    const parts = demo.parts.map((part, index) =>
      index < paths.length
        ? {
            ...part,
            psdSource: {
              documentId: 'art',
              fileName: 'art.psd',
              height: 1,
              path: paths[index]!,
              width: 1,
              x: 0,
              y: 0,
            },
          }
        : part,
    )
    const psdSource = {pathEntries: 4, textUnits: '몸왼팔눈🌟'.length + 2 * 'artart.psd'.length}
    const parse = await parseBoundedImport({...demo, parts}, format)

    await expect(parse({psdSource})).resolves.toMatchObject({ok: true})
    await expect(parse({psdSource: {...psdSource, pathEntries: 3}})).resolves.toMatchObject(
      invalidDocument,
    )
    await expect(
      parse({psdSource: {...psdSource, textUnits: psdSource.textUnits - 1}}),
    ).resolves.toMatchObject(invalidDocument)
  },
)

test.each(['JSON', 'packed'])(
  'should bound skinning across parts in %s imports',
  async (format) => {
    const document = createSkinDocument()
    const bind = (node: PuppetSceneNode): PuppetSceneNode => {
      if (node.kind !== 'part') {
        return {...node, children: node.children.map(bind)}
      }
      const part = document.parts.find(({id}) => id === node.id)!
      const skinning = createSkinBinding(
        document.scene.roots,
        part.id,
        ['Shoulder', 'Elbow'],
        part.mesh.vertices,
      )!
      return {...node, skinning}
    }
    const roots = document.scene.roots.map(bind)
    const skinning = {
      influences: 2 * document.parts.length,
      weights: document.parts.reduce((sum, part) => sum + part.mesh.vertices.length, 0),
    }
    const parse = await parseBoundedImport({...document, scene: {roots}}, format)

    await expect(parse({skinning})).resolves.toMatchObject({ok: true})
    await expect(
      parse({skinning: {...skinning, influences: skinning.influences - 1}}),
    ).resolves.toEqual(invalidDocument)
    await expect(parse({skinning: {...skinning, weights: skinning.weights - 1}})).resolves.toEqual(
      invalidDocument,
    )
  },
)

test.each(['JSON', 'packed'])('should bound spatial mesh data in %s imports', async (format) => {
  const geometry = {indices: [0, 1, 2], vertices: [0, 0, 0, 1, 0, 0, 0, 1, 0]}
  const shape = {
    bounds: {height: 1, width: 1, x: 0, y: 0},
    columns: 1,
    controlPoints: [0, 0, 1, 0, 0, 1, 1, 1],
    deformerType: 'spatial',
    rows: 1,
    spatialOrigin: [0, 0, 0],
  } as const
  const primitive = {
    center: [0, 0, 0],
    id: 'box',
    mode: 'add',
    shape: 'box',
    size: [1, 1, 1],
  } as const
  const meshObject = {
    ...geometry,
    center: primitive.center,
    id: 'mesh',
    kind: 'mesh',
    mode: 'add',
    name: '메시',
    rotation: primitive.center,
    size: primitive.size,
    visible: true,
  } as const
  const group = {
    children: [
      meshObject,
      {...primitive, kind: 'primitive', name: '상자', rotation: primitive.center, visible: true},
    ],
    id: 'root',
    kind: 'group',
    mode: 'add',
    name: '그룹',
    visible: true,
  } as const
  const authored = {
    ...shape,
    spatialMesh: {...geometry, source: {kind: 'authored', objects: [group], resolution: 4}},
  } as const
  const imported = {
    ...shape,
    spatialMesh: {...geometry, source: {kind: 'imported', name: 'scene.glb'}},
  } as const
  const document: PuppetDocument = {
    ...createEmptyDocument(),
    scene: {
      roots: [
        {
          ...shape,
          binding: {rest: authored, steps: [{shape: imported}]},
          children: [],
          id: 'spatial',
          kind: 'deformer',
          locked: false,
          name: 'Spatial',
          spatialMesh: {
            ...geometry,
            source: {
              kind: 'generated',
              operations: [primitive, {...primitive, id: 'next'}],
              resolution: 4,
            },
          },
          visible: true,
        },
      ],
    },
  }
  const spatialMesh = {
    indices: 12,
    sourceNodes: 5,
    textUnits: 'boxnextroot그룹mesh메시box상자scene.glb'.length,
    vertices: 12,
  }
  const parse = await parseBoundedImport(document, format)
  await expect(parse({spatialMesh})).resolves.toMatchObject({ok: true})
  await Promise.all(
    (Object.keys(spatialMesh) as Array<keyof typeof spatialMesh>).map((field) =>
      expect(
        parse({spatialMesh: {...spatialMesh, [field]: spatialMesh[field] - 1}}),
      ).resolves.toEqual(invalidDocument),
    ),
  )
})

test.each(['JSON', 'packed'])('should bound visibility ranges in %s imports', async (format) => {
  const demo = createDemoDocument()
  const range = {maximum: 1, minimum: -1, parameterId: 'angle-x'}
  const [first, second] = demo.scene!.roots
  const visibility = {ranges: 3, textUnits: range.parameterId.length * 3}
  const document = (secondRange: typeof range): PuppetDocument => ({
    ...demo,
    scene: {
      roots: [
        {...first!, parameterVisibility: [range, secondRange]},
        {...second!, parameterVisibility: [range]},
      ],
    },
  })
  const parse = await parseBoundedImport(document({...range, maximum: 0}), format)
  const parseDuplicate = await parseBoundedImport(document(range), format)
  await expect(parse({visibility})).resolves.toMatchObject({ok: true})
  await expect(parse({visibility: {...visibility, ranges: 2}})).resolves.toEqual(invalidDocument)
  await expect(
    parse({visibility: {...visibility, textUnits: visibility.textUnits - 1}}),
  ).resolves.toEqual(invalidDocument)
  await expect(parseDuplicate({visibility})).resolves.toEqual(invalidDocument)
})

test.each(['JSON', 'packed'])('should bound glue work in %s imports', async (format) => {
  const demo = createDemoDocument()
  const [first, second] = demo.parts
  const connections = ['join-1', 'join-2'].map((id) => ({
    composition: 'sequential' as const,
    first: {partId: first!.id, vertexIndex: 0},
    id,
    mode: 'translate' as const,
    second: {partId: second!.id, vertexIndex: 0},
    strength: 1,
    weight: 0.5,
  }))
  const glue = {
    connections: 2,
    textUnits: 2 * ('join-1'.length + first!.id.length + second!.id.length),
    vertexVisits: first!.mesh.vertices.length + second!.mesh.vertices.length,
  }
  const parse = await parseBoundedImport({...demo, glue: connections}, format)
  await expect(parse({glue})).resolves.toMatchObject({ok: true})
  await Promise.all(
    [{connections: 1}, {textUnits: glue.textUnits - 1}, {vertexVisits: glue.vertexVisits - 1}].map(
      (budget) => expect(parse({glue: {...glue, ...budget}})).resolves.toEqual(invalidDocument),
    ),
  )
})

test.each(['JSON', 'packed'])('should bound motion events in %s imports', async (format) => {
  const motions = ['idle', 'wave'].map((id) => ({
    duration: 1,
    events: [{time: 0.5, value: '🌟'}],
    id,
    tracks: [],
  }))
  const motionEvents = {count: 2, textUnits: 4}
  const parse = await parseBoundedImport({...createEmptyDocument(), motions}, format)
  await expect(parse({motionEvents})).resolves.toMatchObject({document: {motions}, ok: true})
  await expect(parse({motionEvents: {...motionEvents, count: 1}})).resolves.toEqual(invalidDocument)
  await expect(parse({motionEvents: {...motionEvents, textUnits: 3}})).resolves.toEqual(
    invalidDocument,
  )
})

test.each(['JSON', 'packed'])(
  'should enforce per-shape and aggregate deformer limits for %s imports',
  async (format) => {
    const {serializePoffoDocument} = await import('../serialize-poffo-document')
    const shape = {
      bounds: {height: 100, width: 100, x: 0, y: 0},
      columns: 1,
      controlPoints: [0, 0, 100, 0, 0, 100, 100, 100],
      rows: 1,
    }
    const wider = {
      ...shape,
      columns: 2,
      controlPoints: [0, 0, 50, 0, 100, 0, 0, 100, 50, 100, 100, 100],
    }
    const document = {
      ...createEmptyDocument(),
      scene: {
        roots: [
          {
            ...shape,
            binding: {rest: shape, steps: [{rest: shape, shape: wider}]},
            children: [],
            id: 'grid',
            kind: 'deformer' as const,
            locked: false,
            name: 'Grid',
            visible: true,
          },
        ],
      },
    }
    const source =
      format === 'JSON'
        ? new Blob([serializeDocument(document)], {type: 'application/json'})
        : await serializePoffoDocument(document)
    const parse = (deformerPoints: {perShape: number; total: number}) =>
      parseDocumentBlob({
        limits: {
          complexity: {...importComplexity, deformerPoints},
          sectionBytes: 100_000,
          totalBytes: 200_000,
        },
        source,
      })

    await expect(parse({perShape: 6, total: 18})).resolves.toMatchObject({ok: true})
    await Promise.all(
      [
        {perShape: 5, total: 18},
        {perShape: 6, total: 17},
      ].map((budget) =>
        expect(parse(budget)).resolves.toEqual({error: {code: 'invalid-document'}, ok: false}),
      ),
    )
  },
)

test.each(['JSON', 'packed'])(
  'should enforce aggregate discrete option budgets for %s imports',
  async (format) => {
    const {serializePoffoDocument} = await import('../serialize-poffo-document')
    const options = [
      {label: '기본', value: 0},
      {label: '🌟', value: 1},
    ]
    const parameters = ['eyes', 'mouth'].map((id) => ({
      defaultValue: 0,
      id,
      maximum: 1,
      minimum: 0,
      name: id,
      options,
    }))
    const document = {...createEmptyDocument(), parameters}
    const source =
      format === 'JSON'
        ? new Blob([serializeDocument(document)], {type: 'application/json'})
        : await serializePoffoDocument(document)
    const budget = {parameterOptions: 4, parameterOptionTextUnits: 8}
    const parse = (optionBudget: typeof budget) =>
      parseDocumentBlob({
        limits: {
          complexity: {...importComplexity, ...optionBudget},
          sectionBytes: 100_000,
          totalBytes: 200_000,
        },
        source,
      })

    await expect(parse(budget)).resolves.toMatchObject({document: {parameters}, ok: true})
    await Promise.all(
      [{parameterOptions: 3}, {parameterOptionTextUnits: 7}].map((smaller) =>
        expect(parse({...budget, ...smaller})).resolves.toEqual({
          error: {code: 'invalid-document'},
          ok: false,
        }),
      ),
    )
  },
)

test.each(['JSON', 'packed'])('should enforce physics budgets for %s imports', async (format) => {
  const {serializePoffoDocument} = await import('../serialize-poffo-document')
  const demo = createDemoDocument()
  const parameterId = 'angle-x'
  const range = {center: 0, maximum: 1, minimum: -1}
  const chain = {
    id: 'ribbon',
    inputs: [{axis: 'x', parameterId, weight: 1}],
    normalization: {angle: range, position: range},
    outputs: [{axis: 'angle', parameterId: 'angle-y', pendulumIndex: 0, scale: 1, weight: 1}],
    pendulums: [{acceleration: 1, length: 1, mobility: 0.9, reaction: 1}],
  } as const
  const physics = {
    chains: [chain, {...chain, id: 'ribbon-back'}],
    pendulums: [
      {
        damping: 1,
        gravity: 9.8,
        id: 'swing',
        inputParameterId: parameterId,
        inputScale: 1,
        length: 1,
        outputParameterId: 'angle-y',
        outputScale: 1,
      },
    ],
  }
  const document = {...demo, physics}
  const budget = {chains: 2, inputs: 2, outputs: 2, pendulums: 3}
  const source =
    format === 'JSON'
      ? new Blob([serializeDocument(document)], {type: 'application/json'})
      : await serializePoffoDocument(document)
  const parse = (physics: typeof budget) =>
    parseDocumentBlob({
      limits: {
        complexity: {...importComplexity, physics},
        sectionBytes: 100_000,
        totalBytes: 200_000,
      },
      source,
    })

  await expect(parse(budget)).resolves.toMatchObject({document: {physics}, ok: true})
  await Promise.all(
    [{chains: 1}, {inputs: 1}, {outputs: 1}, {pendulums: 2}].map((smaller) =>
      expect(parse({...budget, ...smaller})).resolves.toEqual({
        error: {code: 'invalid-document'},
        ok: false,
      }),
    ),
  )
})

test.each(['JSON', 'packed'])(
  'should enforce layer order budgets for %s imports',
  async (format) => {
    const {serializePoffoDocument} = await import('../serialize-poffo-document')
    const demo = createDemoDocument()
    const rule = {
      partIds: [demo.parts[0]!.id],
      placement: 'after',
      referencePartId: demo.parts[1]!.id,
      when: {
        comparison: 'greater-than',
        parameterIds: [demo.parameters![0]!.id],
        threshold: 0,
      },
    } as const
    const layerOrderRules = [rule, {...rule, placement: 'before' as const}]
    const document = {...demo, layerOrderRules}
    const visits = 2 * demo.parts.length * 3 + 4 + 2 * demo.parameters!.length
    const budget = {parameterReferences: 2, partReferences: 4, rules: 2, visits}
    const source =
      format === 'JSON'
        ? new Blob([serializeDocument(document)], {type: 'application/json'})
        : await serializePoffoDocument(document)
    const parse = (layerOrder: typeof budget) =>
      parseDocumentBlob({
        limits: {
          complexity: {...importComplexity, layerOrder},
          sectionBytes: 100_000,
          totalBytes: 200_000,
        },
        source,
      })

    await expect(parse(budget)).resolves.toMatchObject({document: {layerOrderRules}, ok: true})
    await Promise.all(
      [{rules: 1}, {partReferences: 3}, {parameterReferences: 1}, {visits: visits - 1}].map(
        (smaller) =>
          expect(parse({...budget, ...smaller})).resolves.toEqual({
            error: {code: 'invalid-document'},
            ok: false,
          }),
      ),
    )
  },
)

test.each(['JSON', 'packed'])(
  'should enforce aggregate expression budgets for %s imports',
  async (format) => {
    const {serializePoffoDocument} = await import('../serialize-poffo-document')
    const parameter = {blend: 'add' as const, parameterId: 'turn', value: 0.5}
    const document = {
      ...createEmptyDocument(),
      expressions: [
        {id: 'a', name: '미소', parameters: [parameter]},
        {id: 'b', parameters: [parameter]},
        {id: 'c', parameters: []},
      ],
      parameters: [{defaultValue: 0, id: 'turn', maximum: 1, minimum: -1, name: 'Turn'}],
    }
    const complexity = {
      expressionParameters: 2,
      expressions: 3,
      expressionTextUnits: 13,
      indices: 4096,
      keyframes: 512,
      motions: 32,
      offscreenLayers: 32,
      parameters: 1024,
      parts: 32,
      sceneDepth: 16,
      sceneNodes: 64,
      tracks: 128,
      trianglesPerPart: 512,
      vertices: 1024,
    }
    const limits = {complexity, sectionBytes: 100_000, totalBytes: 200_000}
    const source =
      format === 'JSON'
        ? new Blob([serializeDocument(document)], {type: 'application/json'})
        : await serializePoffoDocument(document)

    await expect(parseDocumentBlob({limits, source})).resolves.toMatchObject({
      document: {expressions: document.expressions},
      ok: true,
    })
    await Promise.all(
      [{expressions: 2}, {expressionParameters: 1}, {expressionTextUnits: 12}].map(
        async (budget) => {
          await expect(
            parseDocumentBlob({
              limits: {...limits, complexity: {...complexity, ...budget}},
              source,
            }),
          ).resolves.toEqual({error: {code: 'invalid-document'}, ok: false})
        },
      ),
    )
  },
)

test.each(['JSON', 'packed'])(
  'should enforce parameter group count and text budgets for %s imports',
  async (format) => {
    const {serializePoffoDocument} = await import('../serialize-poffo-document')
    const document = {
      ...createEmptyDocument(),
      parameterGroups: [
        {id: 'head', name: 'Head'},
        {groupId: 'head', id: 'eyes', name: '눈'},
      ],
    }
    const complexity = {
      indices: 4096,
      keyframes: 512,
      motions: 32,
      offscreenLayers: 32,
      parameterGroups: 2,
      parameterGroupTextUnits: 17,
      parameters: 1024,
      parts: 32,
      sceneDepth: 16,
      sceneNodes: 64,
      tracks: 128,
      trianglesPerPart: 512,
      vertices: 1024,
    }
    const limits = {complexity, sectionBytes: 100_000, totalBytes: 200_000}
    const source =
      format === 'JSON'
        ? new Blob([serializeDocument(document)], {type: 'application/json'})
        : await serializePoffoDocument(document)
    const [withinBudget, tooManyGroups, tooMuchText] = await Promise.all([
      parseDocumentBlob({limits, source}),
      parseDocumentBlob({
        limits: {...limits, complexity: {...complexity, parameterGroups: 1}},
        source,
      }),
      parseDocumentBlob({
        limits: {...limits, complexity: {...complexity, parameterGroupTextUnits: 16}},
        source,
      }),
    ])
    expect(withinBudget).toMatchObject({
      document: {parameterGroups: document.parameterGroups},
      ok: true,
    })
    expect(tooManyGroups).toEqual({error: {code: 'invalid-document'}, ok: false})
    expect(tooMuchText).toEqual({error: {code: 'invalid-document'}, ok: false})
  },
)

test('should enforce the aggregate parameter keyform budget for JSON and packed imports', async () => {
  const {serializePoffoDocument} = await import('../serialize-poffo-document')
  const demo = createDemoDocument()
  const binding = demo.parameterBindings![0]!
  const document = {...demo, parameterBindings: [binding, {...binding, id: 'other-binding'}]}
  const count = document.parameterBindings.reduce(
    (total, entry) => total + entry.keyforms.length,
    0,
  )
  const valuesPerBinding = binding.keyforms.reduce(
    (total, {parts}) => parts.reduce((size, part) => size + 1 + part.vertices.length, total),
    0,
  )
  const deformationValues = valuesPerBinding * document.parameterBindings.length
  const complexity = {
    indices: 4096,
    keyframes: 512,
    motions: 32,
    offscreenLayers: 32,
    parameterBindings: 2,
    parameterDeformationValues: deformationValues,
    parameterKeyforms: count,
    parameters: 1024,
    parts: 32,
    sceneDepth: 16,
    sceneNodes: 64,
    tracks: 128,
    trianglesPerPart: 512,
    vertices: 1024,
  }
  const limits = {complexity, sectionBytes: 100_000, totalBytes: 200_000}
  const json = new Blob([serializeDocument(document)], {type: 'application/json'})
  const packed = await serializePoffoDocument(document)

  await Promise.all(
    [json, packed].map(async (source) => {
      const [withinBudget, tooManyBindings, tooManyKeyforms, tooManyValues] = await Promise.all([
        parseDocumentBlob({limits, source}),
        parseDocumentBlob({
          limits: {...limits, complexity: {...complexity, parameterBindings: 1}},
          source,
        }),
        parseDocumentBlob({
          limits: {...limits, complexity: {...complexity, parameterKeyforms: count - 1}},
          source,
        }),
        parseDocumentBlob({
          limits: {
            ...limits,
            complexity: {...complexity, parameterDeformationValues: deformationValues - 1},
          },
          source,
        }),
      ])
      expect(withinBudget).toMatchObject({ok: true})
      expect(tooManyBindings).toEqual({error: {code: 'invalid-document'}, ok: false})
      expect(tooManyKeyforms).toEqual({error: {code: 'invalid-document'}, ok: false})
      expect(tooManyValues).toEqual({error: {code: 'invalid-document'}, ok: false})
    }),
  )
})

vi.mock('brotli-wasm', () => ({
  default: Promise.resolve(createRequire(import.meta.url)('brotli-wasm')),
}))

afterEach(() => vi.restoreAllMocks())
const streamedBlob = (stream: ReadableStream<Uint8Array<ArrayBuffer>>) => {
  const blob = new Blob([])
  vi.spyOn(blob, 'size', 'get').mockReturnValue(20_000_000)
  vi.spyOn(blob, 'stream').mockReturnValue(stream)
  vi.spyOn(blob, 'text').mockRejectedValue(new Error('Full text conversion must not be used'))
  return blob
}

test('should parse small files and preserve a UTF-8 byte order mark', async () => {
  const document = createEmptyDocument()
  expect(
    await parseDocumentBlob({source: new Blob(['\uFEFF', serializeDocument(document)])}),
  ).toEqual({document, ok: true})
})

test('should stream large files and preserve Unicode across byte boundaries', async () => {
  const document = {
    ...createEmptyDocument(),
    motions: [{duration: 1, id: '한글🐈\n"\\', tracks: []}],
  }
  const bytes = new TextEncoder().encode(`\uFEFF${serializeDocument(document)}`)
  let index = 0
  const source = streamedBlob(
    new ReadableStream({
      pull(controller) {
        if (index === bytes.length) {
          controller.close()
        } else {
          controller.enqueue(bytes.subarray(index, index + 1))
          index += 1
        }
      },
    }),
  )
  expect(await parseDocumentBlob({source})).toEqual({document, ok: true})
})

test.each(['{', '[1,]', '{"parts":"invalid"}'])('should report invalid input %s', async (text) => {
  const expected = text === '{"parts":"invalid"}' ? 'invalid-document' : 'invalid-json'
  const source = streamedBlob(new Blob([text]).stream())
  expect(await parseDocumentBlob({source})).toEqual({error: {code: expected}, ok: false})
})

test('should reject a file read error', async () => {
  const error = new Error('read failed')
  const source = streamedBlob(
    new ReadableStream({
      start(controller) {
        controller.error(error)
      },
    }),
  )
  await expect(parseDocumentBlob({source})).rejects.toBe(error)
})

test('should cancel a pending stream when the caller aborts', async () => {
  const cancelled = vi.fn()
  const stream = new ReadableStream({cancel: cancelled})
  const source = streamedBlob(stream)
  let started!: () => void
  const startedReading = new Promise<void>((resolve) => {
    started = resolve
  })
  vi.mocked(source.stream).mockImplementation(() => {
    started()
    return stream
  })
  const controller = new AbortController()
  const pending = parseDocumentBlob({signal: controller.signal, source})
  const reason = new Error('cancelled')
  await startedReading
  controller.abort(reason)
  await expect(pending).rejects.toBe(reason)
  expect(cancelled).toHaveBeenCalledOnce()
})

test('should reject a truncated document without returning its partially parsed fields', async () => {
  const text = serializeDocument(createEmptyDocument()).slice(0, -1)
  const source = streamedBlob(new Blob([text]).stream())
  expect(await parseDocumentBlob({source})).toEqual({error: {code: 'invalid-json'}, ok: false})
})

test('should preserve a syntax-error cancellation reason instead of reporting invalid JSON', async () => {
  const source = streamedBlob(new ReadableStream())
  const controller = new AbortController()
  const pending = parseDocumentBlob({signal: controller.signal, source})
  const reason = new SyntaxError('caller cancelled')
  controller.abort(reason)
  await expect(pending).rejects.toBe(reason)
})

test('should settle cancellation before a pending small-file text read finishes', async () => {
  const source = new Blob([])
  let finish: (value: string) => void = () => undefined
  const reading = new Promise<string>((resolve) => {
    finish = resolve
  })
  let started!: () => void
  const startedReading = new Promise<void>((resolve) => {
    started = resolve
  })
  vi.spyOn(source, 'text').mockImplementation(() => {
    started()
    return reading
  })
  const controller = new AbortController()
  const reason = new Error('cancelled before disk read completes')
  let rejected: unknown
  const pending = parseDocumentBlob({signal: controller.signal, source}).catch((error) => {
    rejected = error
  })
  await startedReading
  controller.abort(reason)
  try {
    await expect.poll(() => rejected, {interval: 1, timeout: 50}).toBe(reason)
  } finally {
    finish('{}')
    await pending
  }
})

test('should remove its abort listener on cancellation and consume a late read failure', async () => {
  const source = new Blob([])
  let fail: (error: Error) => void = () => undefined
  const reading = new Promise<string>((_, reject) => {
    fail = reject
  })
  let started!: () => void
  const startedReading = new Promise<void>((resolve) => {
    started = resolve
  })
  vi.spyOn(source, 'text').mockImplementation(() => {
    started()
    return reading
  })
  const controller = new AbortController()
  const remove = vi.spyOn(controller.signal, 'removeEventListener')
  const pending = parseDocumentBlob({signal: controller.signal, source})
  const reason = new Error('cancelled')
  await startedReading
  controller.abort(reason)
  fail(new Error('late native read failure'))
  await expect(pending).rejects.toBe(reason)
  expect(remove).toHaveBeenCalledWith('abort', expect.any(Function))
})

test('should read a native Poffo file and preserve JSON import', async () => {
  const {serializePoffoDocument} = await import('../serialize-poffo-document')
  const document = createEmptyDocument()
  const file = await serializePoffoDocument(document)
  expect(await parseDocumentBlob({source: new File([file], 'cat.poffo')})).toEqual({
    document,
    ok: true,
  })
  expect(await parseDocumentBlob({source: new Blob([file])})).toEqual({document, ok: true})
})

test('should reject a damaged native file without restoring a partial document', async () => {
  const {serializePoffoDocument} = await import('../serialize-poffo-document')
  const file = await serializePoffoDocument(createEmptyDocument())
  const source = new File([file.slice(0, -1)], 'cat.poffo')
  expect(await parseDocumentBlob({source})).toEqual({error: {code: 'invalid-document'}, ok: false})
})

test('should no longer accept a raw Brotli JSON file', async () => {
  const {brotliCompressSync} = await import('node:zlib')
  const source = new File(
    [brotliCompressSync(serializeDocument(createEmptyDocument()))],
    'cat.json.br',
    {type: 'application/x-brotli'},
  )
  expect(await parseDocumentBlob({source})).toEqual({error: {code: 'invalid-json'}, ok: false})
})

test.each(['signature', 'header'])(
  'should settle cancellation during the native %s read before the read completes',
  async (phase) => {
    const source = phase === 'signature' ? new Blob([]) : new File([], 'cat.poffo')
    const blocked = new Blob([])
    let start!: () => void
    const started = new Promise<void>((resolve) => {
      start = resolve
    })
    let finish!: (value: ArrayBuffer) => void
    const reading = new Promise<ArrayBuffer>((resolve) => {
      finish = resolve
    })
    vi.spyOn(source, 'slice').mockReturnValue(blocked)
    vi.spyOn(blocked, 'arrayBuffer').mockImplementation(() => {
      start()
      return reading
    })
    const controller = new AbortController()
    const reason = new Error('cancelled during native read')
    let rejected: unknown
    const pending = parseDocumentBlob({signal: controller.signal, source}).catch((error) => {
      rejected = error
    })
    await started
    controller.abort(reason)
    try {
      await expect.poll(() => rejected, {interval: 1, timeout: 50}).toBe(reason)
    } finally {
      finish(new ArrayBuffer(0))
      await pending
    }
  },
)
