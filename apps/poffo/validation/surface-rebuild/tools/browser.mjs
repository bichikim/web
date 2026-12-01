import {startRecording} from './start-recording.mjs'
import * as files from 'node:fs/promises'

const fs = {...files, writeFile: (path, data) => files.writeFile(path, data, {flag: 'wx'})}

export async function measure(page, config) {
  await page.evaluate(async () => {
    const api = globalThis.rebuild
    api.stop()
    await api.setView('sleeve')
    await api.setPhysics(true)
  })
  const folder = `${config.output}/`
  await fs.mkdir(folder, {recursive: true})
  const milliseconds = 1000
  await page.evaluate(() => {
    const api = globalThis.rebuild
    api.stop()
    const first = api.entries.map((entry) => entry.frames)
    const ticks = []
    const values = []
    const durationLimit = 12000
    const context = document.getElementById('comparison').getContext('2d')
    const {drawImage} = context
    const presented = api.entries.map(() => [])
    const previous = api.entries.map(() => -1)
    context.drawImage = function drawMeasuredImage(...args) {
      drawImage.apply(this, args)
      const index = api.entries.findIndex((entry) => entry.surface === args[0])
      if (index >= 0 && previous[index] !== api.entries[index].frames) {
        previous[index] = api.entries[index].frames
        presented[index].push({frame: previous[index], time: Date.now()})
      }
    }
    let origin
    const step = (now) => {
      origin ??= now
      ticks.push(now)
      values.push(api.state['body-x'])
      const duration = now - origin
      if (duration < durationLimit) {
        requestAnimationFrame(step)
      } else {
        api.stop()
        context.drawImage = drawImage
        globalThis.measuredPlayback = {
          buffering: api.buffering(),
          duration,
          files: api.entries.map((entry) => ({label: entry.label, sha256: entry.fileSha256})),
          first,
          last: api.entries.map((entry) => entry.frames),
          presented,
          rendering: api.entries.map((entry) => entry.player.getRenderingInfo()),
          ticks,
          values,
        }
      }
    }
    globalThis.measuredPlayback = undefined
    document.getElementById('guides').checked = false
    api.play()
    requestAnimationFrame(step)
  })
  await page.waitForFunction(() => globalThis.measuredPlayback, undefined, {timeout: 30000})
  const result = await page.evaluate(() => globalThis.measuredPlayback)
  await fs.writeFile(`${folder}final.json`, JSON.stringify(result, null, 2))
  console.log({
    buffering: result.buffering,
    compositedFps: result.presented.map(
      (frames) => (frames.length * milliseconds) / result.duration,
    ),
    duration: result.duration,
    inputFps: ((new Set(result.values).size - 1) * milliseconds) / result.duration,
    renderedFps: result.last.map(
      (value, index) => ((value - result.first[index]) * milliseconds) / result.duration,
    ),
  })
}

export async function capture(page, config) {
  const folder = `${config.output}/gui/`
  await fs.mkdir(folder, {recursive: true})
  await fs.mkdir(folder, {recursive: true})
  const loaded = await page.evaluate(() =>
    globalThis.rebuild.entries.map((entry) => ({label: entry.label, sha256: entry.fileSha256})),
  )
  await fs.writeFile(`${folder}identity.json`, JSON.stringify(loaded, null, 2))
  const cases = JSON.parse(await fs.readFile(config.cases, 'utf8'))
  await page.evaluate(async () => {
    const api = globalThis.rebuild
    api.stop()
    await api.setPhysics(false)
    document.getElementById('guides').checked = true
  })
  const frames = []
  for (const [index, input] of cases.entries()) {
    // eslint-disable-next-line no-await-in-loop -- A single comparison renderer must complete each capture.
    const frame = await page.evaluate(async ({view, values}) => {
      const api = globalThis.rebuild
      api.stop()
      await api.setView(view)
      return api.render(values)
    }, input)
    const path = `${String(index).padStart(2, '0')}-${input.view}.png`
    // eslint-disable-next-line no-await-in-loop -- Persist this frame before the next mutation.
    await fs.writeFile(folder + path, Buffer.from(frame.data.split(',')[1], 'base64'))
    frames.push({...input, actual: frame.values, frames: frame.frames, path})
  }
  await fs.writeFile(`${folder}frames.json`, JSON.stringify(frames, null, 2))
  console.log({staticCaptures: frames.length})
}

export async function playback(page, config) {
  const folder = `${config.output}/gui/`
  await fs.mkdir(folder, {recursive: true})
  const {mode, settings} = JSON.parse(await fs.readFile(config.recording, 'utf8'))
  await page.evaluate(startRecording, {mode, settings})
  await page.waitForFunction(() => globalThis.clipDone || globalThis.clipError, undefined, {
    timeout: 60000,
  })
  const result = await page.evaluate(() =>
    globalThis.clipError ? {error: globalThis.clipError} : globalThis.clipDone,
  )
  if (result.error) {
    throw Error(result.error)
  }
  await fs.writeFile(
    `${folder + mode}-playback.webm`,
    Buffer.from(result.data.split(',')[1], 'base64'),
  )
  await fs.writeFile(
    `${folder + mode}-playback.json`,
    JSON.stringify({...result, data: undefined}, null, 2),
  )
  console.log({
    distinctPixelSamples: new Set(
      result.samples.flatMap((row) => (row.hash === undefined ? [] : [row.hash])),
    ).size,
    duration: result.samples.at(-1).elapsed,
    mode,
    samples: result.samples.length,
  })
}

export async function gpu(page, config) {
  const folder = `${config.output}/gui/`
  await fs.mkdir(folder, {recursive: true})
  await fs.mkdir(folder, {recursive: true})
  const plan = JSON.parse(await fs.readFile(`${config.root}/pose-plan.json`, 'utf8'))
  const heads = plan.headValues.flatMap((x) =>
    plan.headValues.map((y) => ({'face-x': x, 'face-y': y})),
  )
  heads.push(...plan.headTilt.map((z) => ({'face-z': z})))
  const poses = heads.flatMap((head) =>
    plan.opens.flatMap((opening) =>
      plan.forms.map((form) => ({...head, 'mouth-form': form, 'mouth-open': opening})),
    ),
  )
  await page.evaluate((poses) => {
    globalThis.gpuResult = undefined
    globalThis.gpuError = undefined
    async function verify() {
      const api = globalThis.rebuild
      api.stop()
      await api.setPhysics(false)
      await api.setView('face')
      document.getElementById('guides').checked = false
      const canvas = document.getElementById('comparison')
      const context = canvas.getContext('2d')
      const column = canvas.width / api.entries.length
      const heading = 44
      const rows = []
      let worst
      for (const values of poses) {
        // eslint-disable-next-line no-await-in-loop -- Compare one completed GPU pose at a time.
        const frame = await api.render(values, false)
        const old = context.getImageData(column, heading, column, canvas.height - heading).data
        const next = context.getImageData(column * 2, heading, column, canvas.height - heading).data
        let changed = 0
        let maxDelta = 0
        let sumDelta = 0
        for (let index = 0; index < old.length; index += 1) {
          const delta = Math.abs(old[index] - next[index])
          maxDelta = Math.max(maxDelta, delta)
          sumDelta += delta
          changed += Number(delta > 1)
        }
        const row = {
          actual: frame.values,
          changedChannelsAboveOne: changed,
          maxDelta,
          meanDelta: sumDelta / old.length,
          values,
        }
        rows.push(row)
        if (
          !worst ||
          row.maxDelta > worst.maxDelta ||
          (row.maxDelta === worst.maxDelta && row.meanDelta > worst.meanDelta)
        ) {
          worst = {...row, data: canvas.toDataURL()}
        }
      }
      globalThis.gpuResult = {
        files: api.entries.map((entry) => ({label: entry.label, sha256: entry.fileSha256})),
        rows,
        worst,
      }
    }
    verify().catch((error) => {
      globalThis.gpuError = String(error)
    })
  }, poses)
  await page.waitForFunction(() => globalThis.gpuResult || globalThis.gpuError, undefined, {
    timeout: 120000,
  })
  const result = await page.evaluate(() =>
    globalThis.gpuError ? {error: globalThis.gpuError} : globalThis.gpuResult,
  )
  if (result.error) {
    throw Error(result.error)
  }
  await fs.writeFile(
    `${folder}protected-face-worst.png`,
    Buffer.from(result.worst.data.split(',')[1], 'base64'),
  )
  result.worst.data = undefined
  await fs.writeFile(`${folder}gpu-preservation.json`, JSON.stringify(result, null, 2))
  console.log({poses: result.rows.length, worst: {...result.worst, actual: undefined}})
}
