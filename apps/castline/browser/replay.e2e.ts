import {type APIRequestContext, expect, test} from 'playwright/test'
import {type RoomLinks, type RoomTicket} from '../preview/network/protocol'
import {createRoom, seatHeaders} from './fixtures'

const volley = "cast('fire-bolt','enemy')\n".repeat(4)

interface MatchOptions {
  readonly base?: string
  readonly opponentOpening?: string
}

async function finishMatch(
  request: APIRequestContext,
  wizard: RoomTicket,
  options: MatchOptions = {},
) {
  const links = await request.get(`/api/rooms/${wizard.code}/links`, {headers: seatHeaders(wizard)})
  await expect(links).toBeOK()
  const {invitationPath}: RoomLinks = await links.json()
  const invitation = new URL(invitationPath ?? '', links.url())
  const key = new URLSearchParams(invitation.hash.slice(1)).get('player')
  const guest = await request.post(`/api/rooms/${wizard.code}/claim`, {data: {key}})
  await expect(guest).toBeOK()
  const opponent: RoomTicket = await guest.json()
  const orders = [volley, '', '', volley, '', '', volley, '']
  const opponentOrders = [options.opponentOpening]
  for (const [revision, source] of orders.entries()) {
    // eslint-disable-next-line no-await-in-loop -- The next revision opens after both orders resolve this phase.
    await Promise.all(
      [wizard, opponent].map(async (seat) => {
        const response = await request.post(`/api/rooms/${seat.code}/submit`, {
          data: {
            ...(seat.side === 'wizard' && revision === 0 ? {base: options.base} : {}),
            revision,
            source: seat.side === 'wizard' ? source : (opponentOrders[revision] ?? ''),
          },
          headers: seatHeaders(seat),
        })
        await expect(response).toBeOK()
      }),
    )
  }
  return {opponent, rematchRevision: orders.length + 1}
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

test('a rematch starts with an empty base tactic and keeps the prior replay', async ({
  page,
  request,
}) => {
  const {links, wizard} = await createRoom(request)
  await finishMatch(request, wizard, {base: 'function main() {}'})
  await page.goto(links.playerPath)
  await page.getByRole('button', {name: '조작 이어받기'}).click()
  await page.getByRole('button', {name: '다시 결투'}).click()
  await page.getByText('기본 전술 코드', {exact: true}).click()
  const editor = page.getByRole('textbox', {name: '한 판 동안 사용할 TypeScript'})
  await expect(editor).toHaveValue('')
  await expect(page.getByRole('button', {name: '대결 다시보기'})).toBeVisible()

  await page.reload()
  await page.getByText('기본 전술 코드', {exact: true}).click()
  await expect(editor).toHaveValue('')
})

test('closing a prior replay returns to the live summon with the same unit ID', async ({
  page,
  request,
}) => {
  const {links, wizard} = await createRoom(request)
  const {opponent, rematchRevision} = await finishMatch(request, wizard, {
    opponentOpening: "cast('summon-boulder','self','back')",
  })
  const reset = await request.post(`/api/rooms/${wizard.code}/reset`, {
    data: {},
    headers: seatHeaders(wizard),
  })
  await expect(reset).toBeOK()
  await Promise.all(
    [wizard, opponent].map(async (seat) => {
      const response = await request.post(`/api/rooms/${seat.code}/submit`, {
        data: {
          revision: rematchRevision,
          source: seat.side === 'wizard' ? "cast('summon-dragon','self')" : '',
        },
        headers: seatHeaders(seat),
      })
      await expect(response).toBeOK()
    }),
  )

  await page.goto(links.playerPath)
  const live = page.getByText(/드래곤 소환 · HP 4 · unit-1/u)
  const archived = page.getByText(/바위 소환 · HP 4 · unit-1/u)
  await expect(live).toBeVisible()
  const canvas = page.getByRole('region', {name: '결투 전장'}).getByLabel(/마법 결투 전장/u)
  await expect(canvas).toBeVisible()
  await page.getByRole('button', {name: '대결 다시보기'}).click()
  await page.getByLabel('재생 단계').selectOption('1')
  await expect(archived).toBeVisible()
  await page.getByRole('button', {name: '현재 대결로'}).click()
  await expect(live).toBeVisible()
  await expect(archived).toHaveCount(0)
})
