import {createHash} from 'node:crypto'
import {stringifyChunked} from '@discoveryjs/json-ext'
import type {PuppetDocument} from '@winter-love/puppet/player'

/** Hashes immutable host snapshots without allocating their entire JSON string or byte buffer. */
export const createDocumentFingerprint = (): ((document: PuppetDocument) => Promise<string>) => {
  const fingerprints = new WeakMap<PuppetDocument, string>()
  return (document) => {
    const existing = fingerprints.get(document)
    if (existing !== undefined) {
      return Promise.resolve(existing)
    }
    const hash = createHash('sha256')
    for (const chunk of stringifyChunked(document)) {
      hash.update(chunk)
    }
    const fingerprint = hash.digest('hex')
    fingerprints.set(document, fingerprint)
    return Promise.resolve(fingerprint)
  }
}
