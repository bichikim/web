import {expect, test} from '@playwright/test'

test('completes a browser calendar handoff with the existing Toss account', async ({page}) => {
  const appSession = 'e2e-toss-session'
  const handoff = 'e2e-calendar-handoff'
  await page.addInitScript((session) => {
    globalThis.localStorage.setItem('__ait_storage:pomo:app-session:v1', session)
  }, appSession)
  await page.route('**/api/app-auth/session', (route) => route.fulfill({status: 204}))
  const completion = Promise.withResolvers<void>()
  await page.route('**/api/calendar/complete', async (route) => {
    await completion.promise
    await route.fulfill({json: {provider: 'google'}})
  })

  try {
    const sent = page.waitForRequest('**/api/calendar/complete')
    const callbackQuery = new URLSearchParams({
      queryParams: JSON.stringify({calendarHandoff: handoff}),
    })
    await page.goto(`/account?${callbackQuery}`)
    const request = await sent
    expect(request.method()).toBe('POST')
    expect(await request.headerValue('authorization')).toBe(`Bearer ${appSession}`)
    expect(request.postDataJSON()).toEqual({handoff})
    await expect(page.getByText('캘린더 연결 확인 중…', {exact: true})).toBeVisible()

    completion.resolve()
    await expect(page.getByRole('heading', {name: 'Google 캘린더가 연결되었습니다'})).toBeVisible()
    await expect(page).toHaveURL(
      (url) =>
        url.searchParams.get('calendar') === 'connected' &&
        !url.searchParams.has('calendarHandoff') &&
        !url.searchParams.has('queryParams'),
    )
  } finally {
    completion.resolve()
  }
})
