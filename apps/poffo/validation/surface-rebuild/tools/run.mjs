import {spawn} from 'node:child_process'
import fs from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
import {configureRun} from './configuration.mjs'
import {compare} from './compare.mjs'
import {verify} from './verify.mjs'

/** Canonical CLI for browser experiments and static parity; no per-run script copies. */
export async function run(args) {
  const config = configureRun(args)
  await fs.mkdir(config.output, {recursive: true})
  const manifest = {...config, created: new Date().toISOString()}
  await fs.writeFile(
    `${config.output}/run-${config.action}.json`,
    JSON.stringify(manifest, null, 2),
    {flag: 'wx'},
  )
  if (config.action === 'compare') {
    return compare(config)
  }
  if (config.action === 'verify') {
    return verify(config)
  }
  const module = new URL('./browser.mjs', import.meta.url).href
  // TaskSpace functions are supplied by Ego's documented script realm, not a Node import.
  const script = `
    const task = await taskSpace(${config.space});
    const page = task.page(${JSON.stringify(config.page)});
    await page.waitForFunction(() => globalThis.rebuildReady === true, undefined, {timeout: 60000});
    const tools = await import(${JSON.stringify(module)});
    await tools[${JSON.stringify(config.action)}](page, ${JSON.stringify(config)});
  `
  await new Promise((resolve, reject) => {
    const child = spawn('ego-browser', ['nodejs'], {stdio: ['pipe', 'inherit', 'inherit']})
    child.once('error', reject)
    child.once('close', (code) =>
      code === 0 ? resolve() : reject(Error(`Ego validation exited ${code}`)),
    )
    child.stdin.end(script)
  })
}
if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await run(process.argv.slice(2))
}
