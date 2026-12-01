import {expect, test} from 'vitest'
import {cp, mkdir, mkdtemp, readFile, rm, writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'

test('should remove deleted skill resources while preserving other distribution files', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'poffo-skill-copy-'))
  try {
    await mkdir(join(directory, 'bin'), {recursive: true})
    await mkdir(join(directory, 'skills/poffo-authoring/references'), {recursive: true})
    await mkdir(join(directory, 'dist/cli'), {recursive: true})
    await cp(
      new URL('../prepare-authoring-skill.mjs', import.meta.url),
      join(directory, 'bin/prepare-authoring-skill.mjs'),
    )
    // Sampler generation has separate integration coverage; this fixture owns only distribution synchronization.
    await writeFile(
      join(directory, 'bin/generate-sampler.mjs'),
      'export const generateSampler = async () => {}\n',
    )
    await writeFile(join(directory, 'skills/poffo-authoring/SKILL.md'), 'current skill')
    await writeFile(
      join(directory, 'skills/poffo-authoring/references/obsolete.md'),
      'obsolete guidance',
    )
    await writeFile(join(directory, 'dist/cli/main.js'), 'retained CLI')
    const {prepareAuthoringSkill} = await import(
      /* @vite-ignore */ pathToFileURL(join(directory, 'bin/prepare-authoring-skill.mjs')).href
    )
    await prepareAuthoringSkill()
    expect(
      await readFile(join(directory, 'dist/skills/poffo-authoring/references/obsolete.md'), 'utf8'),
    ).toBe('obsolete guidance')
    await rm(join(directory, 'skills/poffo-authoring/references/obsolete.md'))
    await writeFile(join(directory, 'skills/poffo-authoring/SKILL.md'), 'revised skill')
    await prepareAuthoringSkill()
    expect(await readFile(join(directory, 'dist/skills/poffo-authoring/SKILL.md'), 'utf8')).toBe(
      'revised skill',
    )
    await expect(
      readFile(join(directory, 'dist/skills/poffo-authoring/references/obsolete.md')),
    ).rejects.toMatchObject({code: 'ENOENT'})
    expect(await readFile(join(directory, 'dist/cli/main.js'), 'utf8')).toBe('retained CLI')
  } finally {
    await rm(directory, {force: true, recursive: true})
  }
})
