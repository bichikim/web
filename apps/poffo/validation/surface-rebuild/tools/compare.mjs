import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import {isDeepStrictEqual} from 'node:util'

const read = async (path) => JSON.parse(await fs.readFile(path, 'utf8'))

export async function compare(config) {
  const repository = new URL('../../../../../', import.meta.url)
  const dependencies = await fs.readdir(new URL('node_modules/.pnpm/', repository))
  const sharpFolder = dependencies.find((name) => name.startsWith('sharp@'))
  const {default: sharp} = await import(
    new URL(`node_modules/.pnpm/${sharpFolder}/node_modules/sharp/dist/index.mjs`, repository)
  )
  const [before, after] = await Promise.all([
    read(`${config.baseline}/frames.json`),
    read(`${config.output}/gui/frames.json`),
  ])
  const rows = await Promise.all(
    after.map(async (frame, index) => {
      assert.deepEqual(frame.values, before[index].values)
      const [old, current] = await Promise.all([
        sharp(`${config.baseline}/${frame.path}`).ensureAlpha().raw().toBuffer(),
        sharp(`${config.output}/gui/${frame.path}`).ensureAlpha().raw().toBuffer(),
      ])
      assert.equal(old.length, current.length)
      let maximumChannelDelta = 0
      let differingChannels = 0
      let totalDelta = 0
      for (const [position, value] of old.entries()) {
        const difference = Math.abs(value - current[position])
        maximumChannelDelta = Math.max(maximumChannelDelta, difference)
        differingChannels += Number(difference > 0)
        totalDelta += difference
      }
      return {
        actualEqual: isDeepStrictEqual(frame.actual, before[index].actual),
        differingChannels,
        maximumChannelDelta,
        meanChannelDelta: totalDelta / old.length,
        path: frame.path,
      }
    }),
  )
  const report = {poses: rows.length, rows}
  await fs.writeFile(`${config.output}/parity.json`, JSON.stringify(report, null, 2), {flag: 'wx'})
  console.log({
    actualEqual: rows.every((row) => row.actualEqual),
    maximumChannelDelta: Math.max(...rows.map((row) => row.maximumChannelDelta)),
    poses: rows.length,
    worstMeanChannelDelta: Math.max(...rows.map((row) => row.meanChannelDelta)),
  })
}
