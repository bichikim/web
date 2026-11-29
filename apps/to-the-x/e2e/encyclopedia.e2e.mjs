import assert from 'node:assert/strict'
import {chromium} from 'playwright'
import {expect} from 'playwright/test'
import {baseURL, selectChoice, sequential, viewportFits} from './session.mjs'
const browser = await chromium.launch({channel: 'chromium', headless: true})
try {
  const page = await browser.newPage({viewport: {height: 768, width: 1366}})
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(`${baseURL}/#/facilities/extractor`)
  await expect(page).toHaveURL(`${baseURL}/#/encyclopedia/facilities/farm`)
  const detail = page.getByRole('region', {name: '시설 상세'})
  await expect(detail.getByRole('heading', {name: '식량 생산 시설'})).toBeVisible()
  await expect(detail).toContainText('+0.2/일')
  await selectChoice(page, detail.getByRole('combobox', {name: '개선 단계'}), '2')
  await expect(detail).toContainText('+0.4/일')
  const list = page.getByRole('navigation', {exact: true, name: '시설 목록'})
  const links = await list.getByRole('link').all()
  await page.goto(`${baseURL}/#/encyclopedia/facilities/generator`)
  await expect(detail.getByRole('heading', {name: '발전 시설'})).toBeVisible()
  await expect(detail).toContainText('+0.3/일')
  await expect(list.getByRole('link', {name: /거주 환경 조절소|승무원 운용 시설/u})).toHaveCount(0)
  assert.ok(links.length >= 7)
  await sequential(links, async (link) => {
    await link.click()
    await expect(link).toHaveAttribute('aria-current', 'page')
    await expect(detail.getByRole('heading', {level: 2})).toBeVisible()
    await detail.getByRole('button', {name: '운영 조건'}).click()
    await expect(detail.getByRole('link', {name: '시설 인원'})).toBeVisible()
  })
  await page
    .getByRole('navigation', {name: '백과사전 분류'})
    .getByRole('link', {name: '기본 개념'})
    .click()
  const article = page.getByRole('region', {name: '기본 개념 상세'})
  await expect(page.getByRole('link', {exact: true, name: '승리 조건'})).toHaveCount(0)
  await expect(article.getByRole('heading', {exact: true, name: '인구'})).toBeVisible()
  await expect(article.getByRole('group', {name: '변형 경로'}).locator('svg')).toBeVisible()
  await article.getByRole('link', {exact: true, name: '패배 조건'}).click()
  await expect(article.getByRole('heading', {exact: true, name: '패배 조건'})).toBeVisible()
  await page.goto(`${baseURL}/#/encyclopedia/colony/production`)
  await page
    .getByRole('navigation', {name: '기본 개념 목록'})
    .getByRole('link', {exact: true, name: '자원 상태'})
    .click()
  await expect(article.getByRole('heading', {exact: true, name: '자원 상태'})).toBeVisible()
  await page.goto(`${baseURL}/#/encyclopedia/colony/fuel`)
  await expect(article.getByRole('heading', {exact: true, name: '에너지원'})).toBeVisible()
  await expect(page.getByRole('link', {exact: true, name: '발전 연료'})).toHaveCount(0)
  const graph = article.getByRole('group', {name: '변형 경로'}).locator('svg')
  await expect(graph).toContainText('에너지원')
  await expect(graph).toContainText('에너지')
  await expect(graph).not.toContainText('발전 연료')
  await page
    .getByRole('navigation', {name: '백과사전 분류'})
    .getByRole('link', {name: '이벤트'})
    .click()
  await expect(
    page.getByRole('navigation', {exact: true, name: '이벤트'}).getByRole('link').first(),
  ).toBeVisible()
  await page
    .getByRole('navigation', {name: '백과사전 분류'})
    .getByRole('link', {exact: true, name: '모함'})
    .click()
  const shipArticle = page.getByRole('region', {exact: true, name: '모함'})
  await expect(shipArticle.getByRole('heading', {exact: true, name: '모함'})).toBeVisible()
  const conceptArt = shipArticle.getByRole('img', {name: '거주 링을 세 구간으로 증축한 모함'})
  await expect(conceptArt).toBeVisible()
  await expect(conceptArt).toHaveJSProperty('naturalWidth', 1369)
  const modules = page.getByRole('navigation', {exact: true, name: '모함 모듈 목록'})
  const overviewLink = modules.getByRole('link', {exact: true, name: '모함'})
  await expect(overviewLink).toHaveAttribute('aria-current', 'page')
  const moduleLinks = await modules
    .getByRole('link')
    .filter({hasNotText: /^모함$/u})
    .all()
  assert.equal(moduleLinks.length, 19)
  const moduleDetail = page.getByRole('region', {exact: true, name: '모함 모듈 목록'})
  await sequential(moduleLinks, async (link) => {
    const name = await link.innerText()
    await link.click()
    await expect(link).toHaveAttribute('aria-current', 'page')
    await expect(moduleDetail.getByRole('heading', {exact: true, level: 2, name})).toBeVisible()
    await expect(moduleDetail).toContainText('모듈 공간')
    await expect(moduleDetail).toContainText('설치 금속')
  })
  await page.setViewportSize({height: 844, width: 390})
  await overviewLink.click()
  await expect(conceptArt).toBeVisible()
  await viewportFits(page)
  assert.deepEqual(errors, [])
  console.log(
    'PASS: legacy redirect, all facilities and levels, scrollable lists, ' +
      'Markdown and direct energy conversion, legacy resource link, event and module navigation, mobile bounds',
  )
} finally {
  await browser.close()
}
