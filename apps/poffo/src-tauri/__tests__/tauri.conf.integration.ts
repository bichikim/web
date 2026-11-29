import {execFile, spawn, spawnSync} from 'node:child_process'
import {once} from 'node:events'
import {readFileSync} from 'node:fs'
import {access, mkdir, mkdtemp, readFile, rm, writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join, resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {promisify, stripVTControlCharacters} from 'node:util'
import {expect, test} from 'vitest'

interface DesktopConfig {
  readonly build: {
    readonly beforeDevCommand: string
    readonly devUrl: string
    readonly frontendDist: string
  }
}

test('should embed the GUI without duplicating the backend CLI and offline skill resources', async () => {
  const config: DesktopConfig = JSON.parse(
    readFileSync(new URL('../tauri.conf.json', import.meta.url), 'utf8'),
  )
  const root = await mkdtemp(join(tmpdir(), 'poffo-embed-'))
  const distribution = join(root, 'dist')
  try {
    await mkdir(join(distribution, 'skills'), {recursive: true})
    await mkdir(join(distribution, 'cli'))
    await writeFile(join(distribution, 'index.html'), '<title>Poffo</title>')
    await writeFile(join(distribution, 'skills/reference.poffo'), 'offline reference')
    await writeFile(join(distribution, 'cli/main.js'), 'backend CLI')
    const moduleUrl = new URL('../../bin/prepare-frontend.mjs', import.meta.url)
    const code = [
      `import {prepareFrontend} from ${JSON.stringify(moduleUrl.href)};`,
      'await prepareFrontend(process.argv[1]);',
    ].join('\n')
    await promisify(execFile)(process.execPath, ['--input-type=module', '-e', code, distribution], {
      timeout: 10_000,
    })
    const embedded = resolve(root, 'src-tauri', config.build.frontendDist)
    expect(await readFile(join(embedded, 'index.html'), 'utf8')).toContain('<title>Poffo</title>')
    await expect(access(join(embedded, 'skills'))).rejects.toMatchObject({code: 'ENOENT'})
    await expect(access(join(embedded, 'cli'))).rejects.toMatchObject({code: 'ENOENT'})
    expect(await readFile(join(distribution, 'skills/reference.poffo'), 'utf8')).toBe(
      'offline reference',
    )
  } finally {
    await rm(root, {force: true, recursive: true})
  }
})

test
  .skipIf(process.platform !== 'darwin' && process.platform !== 'win32')
  .each(['plain', 'colored'])(
  'should start the desktop development server at the URL Tauri waits for with %s output',
  async (outputStyle) => {
    const config: DesktopConfig = JSON.parse(
      readFileSync(new URL('../tauri.conf.json', import.meta.url), 'utf8'),
    )
    const child = spawn(config.build.beforeDevCommand, {
      cwd: fileURLToPath(new URL('../../', import.meta.url)),
      detached: process.platform !== 'win32',
      env: {...process.env, FORCE_COLOR: '1', NO_COLOR: outputStyle === 'plain' ? '1' : ''},
      shell: true,
      signal: AbortSignal.timeout(60_000),
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let output = ''
    const ready = new Promise<string>((resolve, reject) => {
      const capture = (chunk: Buffer) => {
        output += chunk.toString()
        const url = /https?:\/\/(?:localhost|127\.0\.0\.1):\d+\//u.exec(
          stripVTControlCharacters(output),
        )?.[0]
        if (url !== undefined) {
          resolve(url)
        }
      }
      child.stdout.on('data', capture)
      child.stderr.on('data', capture)
      child.once('error', (cause) => reject(new Error(output, {cause})))
      child.once('exit', (code) =>
        reject(new Error(`Desktop dev server exited (${code}): ${output}`)),
      )
    })
    try {
      expect(new URL(await ready).origin).toBe(config.build.devUrl)
      const response = await fetch(config.build.devUrl)
      expect(response.ok).toBe(true)
      expect(await response.text()).toContain('<title>Poffo</title>')
    } finally {
      if (child.exitCode === null && child.pid !== undefined) {
        const exited = once(child, 'exit')
        if (process.platform === 'win32') {
          spawnSync('taskkill', ['/pid', String(child.pid), '/t', '/f'])
        } else {
          process.kill(-child.pid, 'SIGTERM')
        }
        await exited
      }
    }
  },
  65_000,
)
