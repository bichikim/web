/** @vitest-environment node */
import {createRequire} from 'node:module'
import {readFile} from 'node:fs/promises'
import {expect, test, vi} from 'vitest'
import {createEmptyDocument} from '../../create-empty-document'
import {encodeFile} from '../encode-file'
import {decodeFile} from '../decode-file'
import {decodeHeader, POFFO_HEADER_BYTES} from '../header'

vi.mock('brotli-wasm', () => ({
  default: Promise.resolve(createRequire(import.meta.url)('brotli-wasm')),
}))

const fixture = async () => {
  const source = {...createEmptyDocument(), image: 'data:image/png;base64,AAECAw=='}
  return new Uint8Array(await (await encodeFile(source)).arrayBuffer())
}

test.each(['header', 'index', 'metadata', 'asset'])(
  'should reject corrupted %s bytes',
  async (section) => {
    const bytes = await fixture()
    const header = decodeHeader(bytes.subarray(0, POFFO_HEADER_BYTES))
    const positions = {
      asset: bytes.length - 1,
      header: 8,
      index: POFFO_HEADER_BYTES,
      metadata: POFFO_HEADER_BYTES + header.indexLength,
    }
    const offset = positions[section as keyof typeof positions]
    bytes[offset] = section === 'header' ? 255 : (bytes[offset]! + 1) % 256
    await expect(decodeFile(new Blob([bytes]))).rejects.toBeInstanceOf(SyntaxError)
  },
)

test.each(['truncated', 'trailing'])(
  'should reject %s file data instead of restoring a partial document',
  async (kind) => {
    const bytes = await fixture()
    const file =
      kind === 'truncated' ? new Blob([bytes.subarray(0, -1)]) : new Blob([bytes, Uint8Array.of(0)])
    await expect(decodeFile(file)).rejects.toBeInstanceOf(SyntaxError)
  },
)

test('should decode by its bytes without a filename or MIME type', async () => {
  expect(await decodeFile(new Blob([await fixture()]))).toMatchObject(createEmptyDocument())
})

test.each(['section', 'total'] as const)(
  'should reject an ordinary file exceeding its %s budget before decoding metadata',
  async (kind) => {
    const bytes = await fixture()
    const header = decodeHeader(bytes.subarray(0, POFFO_HEADER_BYTES))
    const limits = {
      sectionBytes: kind === 'section' ? header.decodedLength - 1 : bytes.length * 4,
      totalBytes: kind === 'total' ? header.indexLength + header.decodedLength : bytes.length * 4,
    }
    const source = new Blob([bytes])
    const slice = vi.spyOn(source, 'slice')

    await expect(decodeFile(source, {limits})).rejects.toThrow('Poffo decoded byte budget exceeded')
    const metadataOffset = POFFO_HEADER_BYTES + header.indexLength
    expect(slice).not.toHaveBeenCalledWith(metadataOffset, metadataOffset + header.encodedLength)
  },
)

test('should retain packed textures as bytes while preserving the same image in other fields', async () => {
  const image = 'data:image/png;base64,AAECAw=='
  const source = {
    ...createEmptyDocument(),
    authoring: {image, texture: {src: image}},
    parts: ['first', 'second'].map((id) => ({
      id,
      mesh: {indices: [0, 1, 2], uvs: [0, 0, 1, 0, 0, 1], vertices: [0, 0, 1, 0, 0, 1]},
      texture: {height: 1, src: image, width: 1},
    })),
  }
  const textures = new Map<string, Blob>()
  const decoded = await decodeFile(await encodeFile(source), {
    storeTexture(key, blob) {
      textures.set(key, blob)
    },
  })
  const [key, blob] = [...textures][0]!
  expect(textures.size).toBe(1)
  expect(blob.type).toBe('image/png')
  expect(new Uint8Array(await blob.arrayBuffer())).toEqual(Uint8Array.of(0, 1, 2, 3))
  expect(decoded).toMatchObject({
    authoring: {image, texture: {src: image}},
    textureAssets: {'texture-0': key},
  })
})

test('should preserve cancellation instead of reporting a damaged file', async () => {
  const controller = new AbortController()
  const pending = decodeFile(new Blob([await fixture()]), {signal: controller.signal})
  controller.abort(new Error('stop'))
  await expect(pending).rejects.toBe(controller.signal.reason)
})

test.each(['raw', 'compressed'])(
  'should read the fixed %s SDK interoperability fixture',
  async (name) => {
    const directory = new URL('./fixtures/', import.meta.url)
    const expected = JSON.parse(await readFile(new URL('document.json', directory), 'utf8'))
    expected.authoring.float32[1] = -0
    const bytes = await readFile(new URL(`${name}.poffo`, directory))
    expect(await decodeFile(new Blob([bytes]))).toEqual(expected)
  },
)

test('should read the v2 SDK fixture with independently editable exact coordinate copies', async () => {
  const directory = new URL('./fixtures/', import.meta.url)
  const expected = JSON.parse(await readFile(new URL('document.json', directory), 'utf8'))
  expected.authoring.float32[1] = -0
  expected.authoring.copiedCoordinates = [...expected.authoring.float32]
  const bytes = await readFile(new URL('referenced.poffo', directory))
  expect(await decodeFile(new Blob([bytes]))).toEqual(expected)
})
