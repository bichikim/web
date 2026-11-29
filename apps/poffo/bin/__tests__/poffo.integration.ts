import {execFile} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {promisify} from 'node:util'
import {expect, test} from 'vitest'

test('should run ordinary CLI commands without loading the skill build toolchain', async () => {
  const hook = `import {registerHooks} from 'node:module';
registerHooks({resolve(specifier, context, next) {
  if (specifier === 'vite') throw Error('Build tooling unavailable');
  return next(specifier, context);
}});`
  const {stdout} = await promisify(execFile)(process.execPath, [
    '--import',
    `data:text/javascript,${encodeURIComponent(hook)}`,
    fileURLToPath(new URL('../poffo.mjs', import.meta.url)),
    '--help',
  ])
  expect(stdout).toContain('Poffo — one model session')
})
