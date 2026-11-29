import {createHash} from 'node:crypto'
import {readFile} from 'node:fs/promises'
import {isAbsolute, relative, sep} from 'node:path'
import {fileURLToPath} from 'node:url'
import type {Plugin} from 'vite'

const repository = fileURLToPath(new URL('../../../', import.meta.url))
const digest = (value: string | Uint8Array) => createHash('sha256').update(value).digest('hex')

/** Records the source graph and built chunks consumed by the public CPU sampler. */
export const samplerManifest = (): Plugin => ({
  async generateBundle(_options, bundle) {
    const files = new Set<string>()
    const visit = (name: string) => {
      const chunk = bundle[name]
      if (!files.has(name) && chunk?.type === 'chunk') {
        files.add(name)
        chunk.imports.forEach(visit)
        chunk.dynamicImports.forEach(visit)
      }
    }
    visit('sampler.js')
    const chunks = [...files].sort().map((name) => bundle[name]!)
    const configuration = ['../vite.config.ts', '../package.json', './sampler-manifest.ts'].map(
      (path) => fileURLToPath(new URL(path, import.meta.url)),
    )
    const modules = [
      ...new Set([
        ...configuration,
        ...chunks.flatMap((chunk) =>
          chunk.type === 'chunk' ? Object.keys(chunk.modules).filter(isAbsolute) : [],
        ),
      ]),
    ].sort()
    const inputs = await Promise.all(
      modules.map(async (id) => ({
        path: relative(repository, id).split(sep).join('/'),
        sha256: digest(await readFile(id)),
      })),
    )
    const outputs = chunks.map((chunk) => ({
      path: chunk.fileName,
      sha256: digest(chunk.type === 'chunk' ? chunk.code : chunk.source),
    }))
    const version = digest(JSON.stringify({inputs, outputs}))
    this.emitFile({
      fileName: 'sampler-version.json',
      source: `${JSON.stringify({inputs, outputs, version}, null, 2)}\n`,
      type: 'asset',
    })
  },
  name: 'puppet-sampler-manifest',
})
