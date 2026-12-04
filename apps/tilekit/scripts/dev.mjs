import {execFile} from 'node:child_process'
import {createHash, randomUUID} from 'node:crypto'
import {createReadStream, watch} from 'node:fs'
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rename,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises'
import {createServer} from 'node:http'
import {tmpdir} from 'node:os'
import {dirname, extname, join, resolve, sep} from 'node:path'
import {pipeline} from 'node:stream/promises'
import {fileURLToPath} from 'node:url'
import {promisify} from 'node:util'
import {syncLuauAssets} from './luau-assets.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const dist = resolve(root, 'dist')
const generated = 'assets/models/voxel'
const DEFAULT_PORT = 3410
const HISTORY_LIMIT = 128
const CLIENT_BUFFER_LIMIT = 65536
const BUILD_BUFFER_LIMIT = 4194304
const BUILD_ERROR_LIMIT = 4000
const OK = 200
const NOT_FOUND = 404
const METHOD_NOT_ALLOWED = 405
const INTERNAL_ERROR = 500
const port = Number(process.argv[2] ?? DEFAULT_PORT)
const build = promisify(execFile)
const clients = new Set()
const history = []
const generation = randomUUID()
const contentTypes = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.luau', 'text/plain; charset=utf-8'],
  ['.wasm', 'application/wasm'],
  ['.glb', 'model/gltf-binary'],
  ['.png', 'image/png'],
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.webp', 'image/webp'],
  ['.wav', 'audio/wav'],
  ['.ogg', 'audio/ogg'],
  ['.mp3', 'audio/mpeg'],
])
let sequence = 0
let engine = resolve(dist, 'engine')
let engineBuilds
let previousEngine

function publish(update) {
  sequence += 1
  const id = `${generation}/${sequence}`
  const message = `id: ${id}\ndata: ${JSON.stringify(update)}\n\n`
  history.push({id, message})
  if (history.length > HISTORY_LIMIT) {
    history.shift()
  }
  for (const client of clients) {
    if (client.writableLength > CLIENT_BUFFER_LIMIT) {
      client.end()
    } else {
      client.write(message)
    }
  }
}

function subscribe(request, response, since) {
  response.writeHead(OK, {
    'Cache-Control': 'no-store',
    'Content-Type': 'text/event-stream',
  })
  const last = request.headers['last-event-id'] ?? since
  if (last) {
    const index = history.findIndex(({id}) => id === last)
    if (
      last === `${generation}/0` &&
      (history.length < HISTORY_LIMIT || history[0]?.id === `${generation}/1`)
    ) {
      for (const {message} of history) {
        response.write(message)
      }
    } else if (index < 0 && last !== `${generation}/${sequence}`) {
      response.write(`data: ${JSON.stringify({kind: 'restart'})}\n\n`)
    } else {
      for (const {message} of history.slice(index + 1)) {
        response.write(message)
      }
    }
  }
  response.write(`id: ${generation}/${sequence}\ndata: {"kind":"ready"}\n\n`)
  clients.add(response)
  response.on('close', () => clients.delete(response))
}

async function serve(request, response) {
  const url = new URL(request.url, 'http://localhost')
  const path = decodeURIComponent(url.pathname)
  if (path === '/__tilekit_events') {
    subscribe(request, response, url.searchParams.get('since'))
    return
  }
  const fromEngine = path.startsWith('/engine/')
  const directory = fromEngine ? engine : dist
  const relative = fromEngine ? path.slice('/engine/'.length) : path.slice(1) || 'index.html'
  const file = await realpath(resolve(directory, relative))
  if (!file.startsWith(directory + sep)) {
    response.writeHead(NOT_FOUND).end()
    return
  }
  const entry = await stat(file)
  if (!entry.isFile()) {
    response.writeHead(NOT_FOUND).end()
    return
  }
  const type = contentTypes.get(extname(file)) ?? 'application/octet-stream'
  const index = file === resolve(dist, 'index.html')
  const html =
    index &&
    (await readFile(file, 'utf8')).replace(
      '</head>',
      `<meta name="tilekit-dev" content="${generation}/${sequence}" />\n</head>`,
    )
  response.writeHead(OK, {
    'Cache-Control': 'no-store',
    'Content-Length': html ? Buffer.byteLength(html) : entry.size,
    'Content-Type': type,
  })
  if (request.method === 'HEAD' || html) {
    response.end(request.method === 'HEAD' ? undefined : html)
  } else {
    await pipeline(createReadStream(file), response)
  }
}

async function readIfPresent(file) {
  try {
    return await readFile(file)
  } catch (error) {
    if (error.code === 'ENOENT') {
      return undefined
    }
    throw error
  }
}

function assetKind(path) {
  if (path.startsWith('assets/sounds/')) {
    return 'sound'
  }
  if (path.endsWith('.glb')) {
    return 'model'
  }
  return 'texture'
}

async function copyAsset(path) {
  const bytes = await readIfPresent(resolve(root, path))
  if (!bytes) {
    return false
  }
  const output = resolve(dist, path)
  if (bytes.equals((await readIfPresent(output)) ?? Buffer.alloc(0))) {
    return false
  }
  const temporary = `${output}.tilekit-${generation}`
  await mkdir(dirname(output), {recursive: true})
  await writeFile(temporary, bytes)
  await rename(temporary, output)
  return true
}

async function voxelSnapshot() {
  const directory = resolve(dist, generated)
  const files = await readdir(directory, {recursive: true}).catch((error) => {
    if (error.code === 'ENOENT') {
      return []
    }
    throw error
  })
  return new Map(
    await Promise.all(
      files
        .filter((file) => file.endsWith('.glb'))
        .map(async (file) => [
          `${generated}/${file.split(sep).join('/')}`,
          createHash('sha256')
            .update(await readFile(join(directory, file)))
            .digest('hex'),
        ]),
    ),
  )
}

async function make(...targets) {
  const {stdout} = await build('make', targets, {cwd: root, maxBuffer: BUILD_BUFFER_LIMIT})
  if (stdout.trim()) {
    console.log(stdout.trim())
  }
}

let voxels = await voxelSnapshot()
let bakeFailed = false

async function bake() {
  let current
  try {
    await make('voxel-demo')
    current = await voxelSnapshot()
  } catch (error) {
    bakeFailed = true
    throw error
  }
  for (const [path, digest] of current) {
    if (voxels.get(path) !== digest) {
      publish({kind: 'model', path})
    }
  }
  voxels = current
  if (bakeFailed) {
    bakeFailed = false
    publish({kind: 'bake-recovered'})
  }
}

async function rebuildEngine() {
  engineBuilds ??= await realpath(await mkdtemp(join(tmpdir(), 'tilekit-engine-')))
  const next = await mkdtemp(join(engineBuilds, 'revision-'))
  try {
    await make('engine', `ENGINE_OUT=${next}`)
  } catch (error) {
    await rm(next, {force: true, recursive: true})
    throw error
  }
  if (previousEngine) {
    await rm(previousEngine, {force: true, recursive: true})
  }
  if (engine !== resolve(dist, 'engine')) {
    previousEngine = engine
  }
  engine = next
}

const engineSources = new Set([
  'Cargo.toml',
  'Cargo.lock',
  'Makefile',
  'web/audio.js',
  'web/screen-events.js',
])
const webSources = new Set(['scripts/write-web-preview.mjs', 'vite.config.ts'])
const voxelSources = new Set(['scripts/bake-voxel.py', 'Makefile'])
const pending = new Set()

function report(error, key = 'server') {
  const details = String(error.stderr || error.message).trim()
  console.error(details)
  publish({key, kind: 'error', message: details.slice(-BUILD_ERROR_LIMIT)})
}

async function publishChanges(paths) {
  const engineChanged = paths.some((path) => path.startsWith('src/') || engineSources.has(path))
  const webChanged = paths.some((path) => path.startsWith('web/') || webSources.has(path))
  const files = paths.filter((path) =>
    /^assets\/(?:models|sounds)\/.+\.(?:glb|png|jpeg|jpg|webp|wav|mp3|ogg)$/u.test(path),
  )
  const copied = await Promise.all(
    files.map(async (path) => {
      try {
        return (await copyAsset(path)) ? {kind: assetKind(path), path} : undefined
      } catch (error) {
        report(error, path)
        return undefined
      }
    }),
  )
  for (const update of copied) {
    if (update) {
      publish(update)
    }
  }
  if (paths.some((path) => path.startsWith('assets/voxel/') || voxelSources.has(path))) {
    await bake().catch((error) => report(error, 'bake'))
  }
  const scriptsChanged = paths.some(
    (path) => path.startsWith('assets/') && (path.endsWith('.luau') || extname(path) === ''),
  )
  const scripts = scriptsChanged ? await syncLuauAssets() : []
  if (engineChanged || webChanged) {
    try {
      if (engineChanged) {
        await rebuildEngine()
      }
      if (webChanged) {
        await make('web-ui')
      }
      publish({kind: 'restart'})
      return
    } catch (error) {
      report(error, 'build')
    }
  }
  if (scripts.length > 0) {
    publish({kind: 'scripts', paths: scripts})
  }
}

let active
let closing = false
function schedule() {
  if (closing || active || !pending.size) {
    return
  }
  active = Promise.resolve()
    .then(() => {
      const paths = [...pending]
      pending.clear()
      return publishChanges(paths)
    })
    .catch(report)
    .finally(() => {
      active = undefined
      schedule()
    })
}

function changed(path) {
  pending.add(path)
  schedule()
}

const watchers = ['assets', 'src', 'web', 'scripts'].map((directory) =>
  watch(resolve(root, directory), {recursive: true}, (_, file) => {
    if (file && !file.split(sep).some((part) => part.startsWith('.'))) {
      changed(`${directory}/${file.split(sep).join('/')}`)
    }
  }),
)
watchers.push(
  watch(root, (_, file) => {
    if (engineSources.has(file) || webSources.has(file)) {
      changed(file)
    }
  }),
)
for (const watcher of watchers) {
  watcher.on('error', report)
}

const server = createServer((request, response) => {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.writeHead(METHOD_NOT_ALLOWED).end()
    return
  }
  serve(request, response).catch((error) => {
    if (!response.headersSent) {
      response.writeHead(error.code === 'ENOENT' ? NOT_FOUND : INTERNAL_ERROR)
    }
    response.end()
  })
})
server.listen(port, '127.0.0.1', () => {
  console.log(`Tilekit dev · http://127.0.0.1:${port}/`)
})
async function close() {
  closing = true
  for (const watcher of watchers) {
    watcher.close()
  }
  for (const client of clients) {
    client.end()
  }
  server.close()
  await active
  if (engineBuilds) {
    await rm(engineBuilds, {force: true, recursive: true})
  }
}
process.once('SIGINT', close)
process.once('SIGTERM', close)
