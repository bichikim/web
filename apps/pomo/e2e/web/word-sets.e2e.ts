import {expect, test} from '@playwright/test'
import {enterFocusRoom} from '../helpers/settings'

test('should show the word sets on direct navigation', async ({page}) => {
  const response = await page.goto('/language-learning/word-sets')
  expect(response?.ok()).toBe(true)
  await expect(page.getByRole('heading', {level: 1, name: '단어 세트 가져오기'})).toBeVisible()
})

test('should show the catalog error after in-app navigation', async ({page}) => {
  await page.goto('/')
  await enterFocusRoom(page)
  await page.getByRole('button', {exact: true, name: '생각 보조'}).click()
  const dialog = page.getByRole('dialog', {name: 'Pomofi 생각 보조'})
  await dialog.getByRole('tab', {exact: true, name: '학습 단어'}).click()
  await page.route('**/word-sets/index.json', (route) => route.fulfill({status: 503}))
  await dialog.getByRole('link', {name: '단어 세트에서 가져오기'}).click()

  await expect(page).toHaveURL(/\/language-learning\/word-sets$/u)
  await expect(page.getByRole('alert', {name: ''})).toHaveText('단어 세트를 불러오지 못했어요.')
})
