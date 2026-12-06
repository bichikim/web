import {randomUUID} from 'node:crypto'
import {mkdir, readdir, readFile, rename, rm, writeFile} from 'node:fs/promises'
import {dirname, relative, resolve, sep} from 'node:path'
import {fileURLToPath} from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const source = resolve(root, 'assets')
const output = resolve(root, 'dist/assets')
const index = resolve(output, 'luau-modules.json')
const scriptPath = /^(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+\.luau$/u

async function readIfPresent(path) {
  try {
    return await readFile(path)
  } catch (error) {
    if (error.code === 'ENOENT') {
      return undefined
    }
    throw error
  }
}

async function writeIfChanged(path, bytes) {
  const previous = await readIfPresent(path)
  if (previous?.equals(bytes)) {
    return false
  }
  await mkdir(dirname(path), {recursive: true})
  const temporary = `${path}.${randomUUID()}`
  try {
    await writeFile(temporary, bytes)
    await rename(temporary, path)
  } finally {
    await rm(temporary, {force: true})
  }
  return true
}

export async function syncLuauAssets() {
  const entries = await readdir(source, {recursive: true, withFileTypes: true})
  const paths = entries
    .filter((entry) => entry.isFile() && entry.name.endsWith('.luau'))
    .map((entry) => relative(source, resolve(entry.parentPath, entry.name)).split(sep).join('/'))
    .sort()
  const previous = JSON.parse((await readIfPresent(index))?.toString() ?? '[]')
  const current = new Set(paths)
  const removed = previous.filter((path) => scriptPath.test(path) && !current.has(path))
  const copied = await Promise.all(
    paths.map(async (path) => {
      if (!scriptPath.test(path)) {
        throw new Error(`잘못된 Luau 에셋 경로: ${path}`)
      }
      return (await writeIfChanged(resolve(output, path), await readFile(resolve(source, path))))
        ? path
        : null
    }),
  )
  await Promise.all(removed.map((path) => rm(resolve(output, path), {force: true})))
  await writeIfChanged(index, Buffer.from(`${JSON.stringify(paths)}\n`))
  return [...copied.filter((path) => path !== null), ...removed].map((path) => `assets/${path}`)
}
