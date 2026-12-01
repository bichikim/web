import {createHash} from 'node:crypto'
import {expect, test} from 'vitest'
import {createEmptyDocument} from '@winter-love/puppet/player'
import {createDocumentFingerprint} from '../create-document-fingerprint'

test('should match the existing JSON fingerprint across UTF-8 chunk boundaries', async () => {
  const document = {...createEmptyDocument(), name: '한글🙂'.repeat(20_000)}
  const expected = createHash('sha256').update(JSON.stringify(document)).digest('hex')
  const fingerprint = createDocumentFingerprint()
  expect(await fingerprint(document)).toBe(expected)
  expect(await fingerprint(document)).toBe(expected)
})

test('should fingerprint a new snapshot after an edit without changing the old fingerprint', async () => {
  const before = createEmptyDocument()
  const after = {...before, framesPerSecond: 60}
  const fingerprint = createDocumentFingerprint()
  const original = await fingerprint(before)
  expect(await fingerprint(after)).not.toBe(original)
  expect(await fingerprint(before)).toBe(original)
})
