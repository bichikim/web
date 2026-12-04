import {expect, test} from 'playwright/test'

test('restores the position last explicitly saved by Luau after a page reload', async ({page}) => {
  await page.goto('/?example=save')
  const status = page.locator('#example-state')
  const moveRight = page.getByRole('button', {name: '오른쪽 이동'})

  await expect(status).toHaveText('위치 (2, 2) · 저장 기록 없음')
  await moveRight.click()
  await expect(status).toHaveText('위치 (3, 2)')
  await page.getByRole('button', {exact: true, name: '저장'}).click()
  await expect(status).toHaveText('위치 (3, 2) · 저장됨')
  await moveRight.click()
  await expect(status).toHaveText('위치 (4, 2)')

  await page.reload()
  await expect(status).toHaveText('위치 (3, 2) · 불러옴')
  await expect(page.getByRole('alert')).toBeHidden()
})

test('reports a failed write and can still load the previous save', async ({page}) => {
  await page.goto('/?example=save')
  const status = page.locator('#example-state')
  const save = page.getByRole('button', {exact: true, name: '저장'})
  const moveRight = page.getByRole('button', {name: '오른쪽 이동'})
  await expect(status).toHaveText('위치 (2, 2) · 저장 기록 없음')
  await save.click()
  await expect(status).toHaveText('위치 (2, 2) · 저장됨')
  await moveRight.click()
  await expect(status).toHaveText('위치 (3, 2)')

  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException('Storage quota exceeded', 'QuotaExceededError')
    }
  })
  await save.click()
  await expect(status).toHaveText('위치 (3, 2) · 저장 데이터를 기록하지 못했습니다.')
  await page.getByRole('button', {exact: true, name: '불러오기'}).click()
  await expect(status).toHaveText('위치 (2, 2) · 불러옴')
})
