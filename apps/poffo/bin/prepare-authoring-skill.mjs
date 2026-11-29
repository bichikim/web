import {cp, rm} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {generateSampler} from './generate-sampler.mjs'

export const prepareAuthoringSkill = async () => {
  await generateSampler(
    fileURLToPath(new URL('../skills/poffo-authoring/scripts', import.meta.url)),
  )
  await rm(new URL('../dist/skills', import.meta.url), {force: true, recursive: true})
  await cp(new URL('../skills', import.meta.url), new URL('../dist/skills', import.meta.url), {
    recursive: true,
  })
}
