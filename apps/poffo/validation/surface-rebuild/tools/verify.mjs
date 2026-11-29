// @ts-check
import fs from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {evaluateEvidence} from './evaluate-evidence.mjs'
import {parseEvidence} from './parse-evidence.mjs'

/** @param {string} path @returns {Promise<unknown>} */
const read = async (path) => JSON.parse(await fs.readFile(path, 'utf8'))

/**
 * Reads the evidence, evaluates it and exclusively creates the existing JSON report.
 * @param {import('./types').VerificationConfig} config
 * @returns {Promise<void>}
 */
export async function verify(config) {
  const [before, current, playback, parity, identity, cases, captures, frames] = await Promise.all([
    read(config.reference),
    read(`${config.output}/final.json`),
    read(`${config.output}/gui/sleeve-playback.json`),
    read(`${config.output}/parity.json`),
    read(`${config.root}/identity.json`),
    read(config.cases),
    read(`${config.output}/gui/identity.json`),
    read(`${config.output}/gui/frames.json`),
  ])
  const native = await fs.readFile(`${config.root}/output/model.poffo`)
  const modelSha256 = createHash('sha256').update(native).digest('hex')
  const evidence = parseEvidence({
    before,
    captures,
    cases,
    current,
    frames,
    identity,
    modelSha256,
    parity,
    playback,
  })
  const report = evaluateEvidence(evidence)
  await fs.writeFile(`${config.output}/verification.json`, JSON.stringify(report, null, 2), {
    flag: 'wx',
  })
  console.log(report)
}
