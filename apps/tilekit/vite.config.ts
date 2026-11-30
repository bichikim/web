import solid from '@solidjs/vite-plugin'
import {glob, rm} from 'node:fs/promises'
import {basename, join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {defineConfig} from 'vite'

const uiDirectory = 'ui'
const legacyChunkHashLength = 8
const legacyDevChunks = `assets/dev-${'[A-Za-z0-9_-]'.repeat(legacyChunkHashLength)}.js`
const runtimePaths = {
  '/engine/tilekit.js': './engine/tilekit.js',
  '/wasi.js': './wasi.js',
}

export default defineConfig({
  base: './',
  build: {
    assetsDir: uiDirectory,
    emptyOutDir: false,
    outDir: '../dist',
    rolldownOptions: {
      external: Object.keys(runtimePaths),
      output: {
        chunkFileNames: ({name}) =>
          `${uiDirectory}/${name === 'dev' ? 'dev.js' : '[name]-[hash].js'}`,
        entryFileNames: 'main.js',
        paths: runtimePaths,
      },
    },
  },
  plugins: [
    solid(),
    {
      name: 'tilekit-prune-ui-output',
      async writeBundle({dir}, bundle) {
        if (dir === undefined) {
          return
        }
        const obsolete: string[] = []
        for await (const entry of glob([`${uiDirectory}/*`, legacyDevChunks], {
          cwd: dir,
          withFileTypes: true,
        })) {
          const fileName = `${basename(entry.parentPath)}/${entry.name}`
          if (entry.isFile() && !Object.hasOwn(bundle, fileName)) {
            obsolete.push(join(entry.parentPath, entry.name))
          }
        }
        await Promise.all(obsolete.map((path) => rm(path, {force: true})))
      },
    },
  ],
  publicDir: false,
  root: fileURLToPath(new URL('./web', import.meta.url)),
})
