import {cp, mkdir, readdir, rm} from 'node:fs/promises'
import {join} from 'node:path'

/** Copies public GUI files for native embedding; CLI and offline skills stay in runtime resources. */
export const prepareFrontend = async (distribution) => {
  const destination = join(distribution, 'desktop')
  const entries = await readdir(distribution)
  const backend = new Set(['cli', 'skills', 'desktop'])
  await rm(destination, {force: true, recursive: true})
  await mkdir(destination)
  await Promise.all(
    entries
      .filter((name) => !backend.has(name))
      .map((name) => cp(join(distribution, name), join(destination, name), {recursive: true})),
  )
  return destination
}
