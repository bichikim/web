import {copyFile, mkdir, readFile, writeFile} from 'node:fs/promises'

const webDirectory = new URL('../web/', import.meta.url)
const outputDirectory = new URL('../dist/', import.meta.url)

/**
 * @param {object} generator HTML에서 사용하는 스타일을 만드는 생성기.
 * @param {(html: string, options: {preflights: boolean}) => Promise<{css: string}>} generator.generate
 * HTML과 생성 옵션을 받아 삽입할 CSS를 반환한다.
 */
export async function writeWebPreview(generator) {
  const html = await readFile(new URL('index.html', webDirectory), 'utf8')
  /** @type {string[]} */
  const wasiAssets = JSON.parse(await readFile(new URL('wasi-assets.json', webDirectory), 'utf8'))
  const {css} = await generator.generate(html, {preflights: false})
  const output = html.replace('<style data-unocss></style>', `<style data-unocss>${css}</style>`)
  await mkdir(outputDirectory, {recursive: true})
  await Promise.all(
    ['main.js', 'dev.js', 'screen.js', ...wasiAssets].map((name) =>
      copyFile(new URL(name, webDirectory), new URL(name, outputDirectory)),
    ),
  )
  await writeFile(new URL('index.html', outputDirectory), output)
}
