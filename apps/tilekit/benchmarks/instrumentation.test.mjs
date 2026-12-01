import {strict as assert} from 'node:assert'
import {spawnSync} from 'node:child_process'
import {mkdtempSync, rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {test} from 'node:test'
import {fileURLToPath} from 'node:url'

const packagePath = fileURLToPath(new URL('.', import.meta.url))

const check = (command, arguments_, options = {}) => {
  const result = spawnSync(command, arguments_, {encoding: 'utf8', timeout: 60_000, ...options})
  assert.equal(result.error, undefined)
  assert.equal(result.status, 0, result.stderr || result.stdout)
}

test('pure instrumentation contracts and fixtures', () => {
  const directory = mkdtempSync(join(tmpdir(), 'tilekit-instrumentation-'))
  const binary = join(directory, 'contracts')
  try {
    check('rustc', [
      '--edition',
      '2024',
      '--test',
      join(packagePath, 'build/instrumentation/mod.rs'),
      '-o',
      binary,
    ])
    check(binary, [])
  } finally {
    rmSync(directory, {force: true, recursive: true})
  }
})

test('diagnostic instrumentation builds for every source layout', async (context) => {
  const runVersion = (version) =>
    context.test(version, () => {
      const env = {...process.env}
      delete env.TILEKIT_EVENT_CANDIDATE
      let features = 'diagnostic'
      if (['baseline', 'previous', 'reference'].includes(version)) {
        features += `,${version}`
      } else if (version !== 'current') {
        env.TILEKIT_EVENT_CANDIDATE = version
      }
      check(
        'cargo',
        [
          'check',
          '--manifest-path',
          join(packagePath, 'Cargo.toml'),
          '--target-dir',
          fileURLToPath(new URL('../target', import.meta.url)),
          '--features',
          features,
          '--locked',
          '--offline',
          '--quiet',
        ],
        {env},
      )
    })
  await [
    'current',
    'baseline',
    'previous',
    'reference',
    'array',
    'snapshot',
    'indexed',
    'buffers',
    'publication',
  ].reduce((previous, version) => previous.then(() => runVersion(version)), Promise.resolve())
})
