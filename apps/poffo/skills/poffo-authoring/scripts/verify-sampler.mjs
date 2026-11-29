import {createHash} from 'node:crypto'
import {readFile} from 'node:fs/promises'

/** Checks the shipped artifact without requiring the source checkout or SDK installation. */
export const verifySampler = async (directory = new URL('./', import.meta.url)) => {
  const manifest = JSON.parse(await readFile(new URL('sample-version.json', directory), 'utf8'))
  for (const [name, expected] of [
    ['sample.mjs', manifest.bundleSha256],
    ['sample-notices.txt', manifest.noticesSha256],
  ]) {
    // eslint-disable-next-line no-await-in-loop
    const bytes = await readFile(new URL(name, directory))
    if (createHash('sha256').update(bytes).digest('hex') !== expected) {
      throw Error(`sampler-integrity-mismatch: ${name}; regenerate the authoring skill`)
    }
  }
  return manifest.engineVersion
}
