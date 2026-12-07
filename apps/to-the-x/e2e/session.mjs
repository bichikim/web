import assert from 'node:assert/strict'
import {expect} from 'playwright/test'
export const baseURL = process.env.TO_THE_X_URL ?? 'http://127.0.0.1:4310'
export const selectChoice = async (page, trigger, value) => {
  await trigger.click()
  await page
    .getByRole('listbox')
    .locator(`[role="option"][value=${JSON.stringify(value)}]`)
    .click()
  await expect(trigger).toHaveAttribute('aria-expanded', 'false')
  await expect(trigger).toHaveAttribute('value', value)
}
const DAYS_PER_MONTH = 30
export const journeyMonth = (month = 1) => {
  const days = Array.from(
    {length: DAYS_PER_MONTH},
    (_day, index) => (month - 1) * DAYS_PER_MONTH + index + 1,
  )
  return new RegExp(`^여정 (?:${days.join('|')})일째$`, 'u')
}
export const startJourney = async (page, developmentSpeed = true) => {
  await page.goto(baseURL)
  await page.getByRole('spinbutton', {name: '세계 시드'}).fill('731')
  const speed = page.getByRole('checkbox', {name: '개발용 속도'})
  await expect(speed).not.toBeChecked()
  await speed.setChecked(developmentSpeed)
  await page.getByRole('button', {name: '여정 시작'}).click()
  await expect(page.locator('canvas')).toBeVisible()
  await expect(page.getByTestId('turn')).toHaveText(journeyMonth())
}
export const exportSave = async (page) => {
  await page.getByRole('button', {exact: true, name: '설정'}).click()
  const pending = page.waitForEvent('download')
  await page.getByRole('button', {name: '저장 내보내기'}).click()
  const stream = await (await pending).createReadStream()
  assert.ok(stream)
  const chunks = []
  for await (const chunk of stream) {
    chunks.push(chunk)
  }
  await page.getByRole('button', {name: '설정 닫기'}).click()
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}
export const importSave = async (page, saved) => {
  await page.getByRole('button', {exact: true, name: '설정'}).click()
  await page.getByLabel('저장 가져오기').setInputFiles({
    buffer: Buffer.from(JSON.stringify(saved)),
    mimeType: 'application/json',
    name: 'journey.json',
  })
  await expect(page.getByRole('dialog', {name: '기록과 설정'})).not.toBeVisible()
  await expect(page.getByTestId('turn')).toHaveText(journeyMonth(saved.turn))
}
export const sequential = (items, action) =>
  items.reduce(
    (previous, item, index) => previous.then(() => action(item, index)),
    Promise.resolve(),
  )
export const clearCommand = async (page) => {
  const input = page.getByRole('region', {name: '텍스트 명령'}).locator('form')
  const remove = input.getByRole('button', {name: / 삭제$/u})
  if ((await remove.count()) > 0) {
    await remove.first().click()
    await clearCommand(page)
  }
}
export const queueCommand = async (page, fields, submit = '명령 시작') => {
  const command = page.getByRole('region', {name: '텍스트 명령'})
  await clearCommand(page)
  await sequential(fields, async (field) => {
    const buttons = command.getByRole('button', {exact: !field.prefix, name: field.text})
    const token = field.prefix ? buttons.and(command.locator('button[aria-pressed]')) : buttons
    if ((await token.count()) === 0) {
      const number = command.getByRole('textbox', {exact: true, name: field.label})
      if (await number.isVisible()) {
        await number.fill(field.text)
        await number.press('Enter')
      } else {
        await command.getByRole('combobox').fill(field.text)
        try {
          await command
            .getByRole('option', {
              exact: field.option === undefined,
              name: field.option ?? field.text,
            })
            .click()
        } catch (error) {
          console.error({
            field,
            input: await command.getByRole('combobox').inputValue(),
            terminal: await command.innerText(),
          })
          throw error
        }
      }
    }
    await expect(token).toBeVisible()
  })
  const keepResponse = page.waitForResponse(
    (response) =>
      response.url().endsWith('/api/game/journey') && response.request().method() === 'POST',
  )
  await command.getByRole('button', {name: submit}).click()
  const response = await keepResponse
  assert.ok(response.ok(), await response.text())
  await expect(command.getByRole('combobox')).toHaveValue('')
  return (await response.json()).snapshot
}
export const viewportFits = async (page) => {
  const bounds = await page.evaluate(() => ({
    height: document.documentElement.scrollHeight,
    innerHeight,
    innerWidth,
    width: document.documentElement.scrollWidth,
  }))
  assert.ok(
    bounds.width <= bounds.innerWidth && bounds.height <= bounds.innerHeight,
    JSON.stringify(bounds),
  )
}
