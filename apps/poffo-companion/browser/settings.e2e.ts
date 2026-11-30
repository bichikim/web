import {expect, test} from 'playwright/test'

test('should reuse the displayed character when opening model settings', async ({page}) => {
  test.setTimeout(60_000)
  const preparations: string[] = []
  page.on('worker', (worker) => {
    if (worker.url().includes('prepare-puppet-document-worker')) {
      preparations.push(worker.url())
    }
  })

  await page.goto('/')
  await expect(page.getByText('캐릭터 불러오는 중')).toHaveCount(0, {timeout: 30_000})
  await expect(page.locator('canvas')).toBeVisible()
  expect(preparations).toHaveLength(1)

  const settings = page.getByRole('button', {exact: true, name: '설정'})
  const openModelSettings = async () => {
    await settings.click()
    await page.getByText('동작과 터치', {exact: true}).click()
    await expect(page.getByRole('button', {name: '+ 관절 연결'})).toBeEnabled({timeout: 20_000})
    await page.getByRole('button', {exact: true, name: '닫기'}).click()
  }
  await openModelSettings()
  await openModelSettings()
  expect(preparations).toHaveLength(1)
})
