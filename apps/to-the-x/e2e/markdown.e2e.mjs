import assert from 'node:assert/strict'
import {readFile, writeFile} from 'node:fs/promises'
import {chromium} from 'playwright'
import {expect} from 'playwright/test'
const file = new URL('../src/content/encyclopedia/colony/population.md', import.meta.url)
const original = await readFile(file, 'utf8')
const modified = original
  .replace('# 인구\n', '# 인구 문서 확인\n')
  .replace(
    '주민 수를 나타내는',
    '**원문 수정 확인** · [자연 자원 생산](natural-production.md) · 주민 수를 나타내는',
  )
assert.notEqual(modified, original)
const restore = async () => {
  const current = await readFile(file, 'utf8')
  if (current !== original) {
    assert.equal(current, modified, '원문에 다른 변경이 생겨 자동 복원을 중단합니다.')
    await writeFile(file, original)
  }
}
const browser = await chromium.launch({channel: 'chromium', headless: true, timeout: 20000})
try {
  const page = await browser.newPage({viewport: {height: 768, width: 1366}})
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  const baseURL = process.env.TO_THE_X_URL ?? 'http://127.0.0.1:4310'
  await page.goto(`${baseURL}/#/encyclopedia/colony/population`)
  const detail = page.getByRole('region', {name: '기본 개념 상세'})
  const list = page.getByRole('navigation', {exact: true, name: '기본 개념 목록'})
  await expect(detail.getByRole('heading', {exact: true, name: '인구'})).toBeVisible()
  await writeFile(file, modified)
  await expect(detail.getByRole('heading', {exact: true, name: '인구 문서 확인'})).toBeVisible()
  await expect(list.getByRole('link', {exact: true, name: '인구 문서 확인'})).toBeVisible()
  assert.equal(
    await detail.getByText('원문 수정 확인', {exact: true}).evaluate((element) => element.tagName),
    'STRONG',
  )
  const link = detail.getByRole('link', {exact: true, name: '자연 자원 생산'}).first()
  await expect(link).toHaveAttribute('href', '#/encyclopedia/colony/natural-production')
  await link.click()
  await expect(detail.getByRole('heading', {exact: true, name: '자연 자원 생산'})).toBeVisible()
  await page.goBack()
  await expect(detail.getByRole('heading', {exact: true, name: '인구 문서 확인'})).toBeVisible()
  await restore()
  await expect(detail.getByRole('heading', {exact: true, name: '인구'})).toBeVisible()
  await expect(detail).toContainText('주민 수를 나타내는')
  await expect(detail.getByText('원문 수정 확인', {exact: true})).toHaveCount(0)
  assert.equal(await readFile(file, 'utf8'), original)
  assert.deepEqual(errors, [])
  console.log(
    'PASS: editing Markdown updates title, navigation, formatting and relative links; source restored',
  )
} finally {
  try {
    await restore()
  } finally {
    await browser.close()
  }
}
