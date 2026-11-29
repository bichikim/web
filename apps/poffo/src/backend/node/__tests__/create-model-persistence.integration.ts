import {afterEach, beforeEach, expect, test} from 'vitest'
import {mkdir, mkdtemp, readFile, rm, symlink, writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {createEmptyDocument, serializePoffoDocument} from '@winter-love/puppet/player'
import {createModelPersistence} from '../create-model-persistence'

let directory: string
let workspace: string
beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'poffo-recovery-'))
  workspace = join(directory, 'workspace')
  await mkdir(join(workspace, '.poffo'), {recursive: true})
})
afterEach(async () => {
  await rm(directory, {force: true, recursive: true})
})

test('should reject a recovery symlink outside the selected workspace without reading it as the model', async () => {
  const content = await serializePoffoDocument(createEmptyDocument())
  const external = join(directory, 'external.poffo')
  const bytes = new Uint8Array(await content.arrayBuffer())
  await writeFile(external, bytes)
  await symlink(external, join(workspace, '.poffo/recovery.poffo'))
  await expect(createModelPersistence(workspace)).rejects.toThrow('outside-workspace')
  expect(await readFile(external)).toEqual(Buffer.from(bytes))
})

test('should restore an in-workspace recovery symlink and start empty when recovery is absent', async () => {
  const empty = await createModelPersistence(workspace)
  expect(empty.initial.parts).toHaveLength(0)
  const document = {...empty.initial, framesPerSecond: 48}
  const content = await serializePoffoDocument(document)
  await writeFile(join(workspace, 'saved.poffo'), new Uint8Array(await content.arrayBuffer()))
  await symlink(join(workspace, 'saved.poffo'), join(workspace, '.poffo/recovery.poffo'))
  const restored = await createModelPersistence(workspace)
  expect(restored.initial.framesPerSecond).toBe(48)
})
