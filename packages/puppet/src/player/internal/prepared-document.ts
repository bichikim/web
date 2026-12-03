import type {PuppetDocument} from '../document'

declare const preparedDocumentBrand: unique symbol

export type PreparedPuppetDocument = PuppetDocument & {
  readonly [preparedDocumentBrand]: true
}

interface PreparedResources {
  readonly runtimeSection: Blob | undefined
  readonly textures: ReadonlyMap<string, Blob> | undefined
}

const preparedDocuments = new WeakMap<object, PreparedResources>()

export const preparedRuntimeSection = (document: PuppetDocument): Blob | undefined =>
  preparedDocuments.get(document)?.runtimeSection

export const preparedTextures = (document: PuppetDocument): ReadonlyMap<string, Blob> | undefined =>
  preparedDocuments.get(document)?.textures

export const preparedTexture = (document: PuppetDocument, key: string): Blob | undefined =>
  preparedTextures(document)?.get(key)

export function assertPreparedPuppetDocument(
  document: PuppetDocument,
): asserts document is PreparedPuppetDocument {
  if (!preparedDocuments.has(document)) {
    throw new TypeError('Puppet document must be prepared before it is passed to the player')
  }
}

export const isPreparedPuppetDocument = (value: unknown): value is PreparedPuppetDocument =>
  typeof value === 'object' && value !== null && preparedDocuments.has(value)

export const markPreparedPuppetDocument = (
  document: PuppetDocument,
  runtimeSection?: Blob,
  textures?: ReadonlyMap<string, Blob>,
): PreparedPuppetDocument => {
  if (runtimeSection !== undefined || textures !== undefined || !preparedDocuments.has(document)) {
    preparedDocuments.set(document, {runtimeSection, textures})
  }
  return document as PreparedPuppetDocument
}
