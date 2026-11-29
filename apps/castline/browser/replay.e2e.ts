import {type APIRequestContext, expect, test} from 'playwright/test'
import {type RoomTicket} from '../preview/network/protocol'
import {createRoom, seatHeaders} from './fixtures'

const volley = "cast('fire-bolt','enemy')\n".repeat(4)

async function finishMatch(request: APIRequestContext, wizard: RoomTicket) {
  const guest = await request.post(`/api/rooms/${wizard.code}/join`)
  await expect(guest).toBeOK()
  const opponent: RoomTicket = await guest.json()
  const orders = [volley, '', '', volley, '', '', volley, '']
  for (const [revision, source] of orders.entries()) {
    // eslint-disable-next-line no-await-in-loop -- The next revision opens after both orders resolve this phase.
    await Promise.all(
      [wizard, opponent].map(async (seat) => {
        const response = await request.post(`/api/rooms/${seat.code}/submit`, {
          data: {revision, source: seat.side === 'wizard' ? source : ''},
          headers: seatHeaders(seat),
        })
        await expect(response).toBeOK()
      }),
    )
  }
}

test('replay seeks between boards and can restart from its last frame', async ({page, request}) => {
  const {links, wizard} = await createRoom(request)
  await finishMatch(request, wizard)
  await page.goto(links.playerPath)
  const hp = page.getByRole('progressbar', {name: '상대 체력'})
  await expect(hp).toHaveAttribute('value', '0')
  await page.getByRole('button', {name: '대결 다시보기'}).click()
  const step = page.getByLabel('재생 단계')
  await expect(step).toHaveValue('0')
  await expect(hp).toHaveAttribute('value', '18')

  await step.selectOption('2')
  await expect(hp).toHaveAttribute('value', '10')
  await step.selectOption('8')
  await expect(hp).toHaveAttribute('value', '0')
  await page.getByRole('button', {name: '처음부터 재생'}).click()
  await expect(page.getByRole('button', {name: '일시정지'})).toBeVisible()
  await expect(step).not.toHaveValue('8')
  await expect(step).toHaveValue('8', {timeout: 15_000})
  await expect(hp).toHaveAttribute('value', '0')
  await page.getByRole('button', {name: '현재 대결로'}).click()
  await expect(page.getByRole('heading', {name: '대결 기록'})).toHaveCount(0)
  await expect(hp).toHaveAttribute('value', '0')
})
