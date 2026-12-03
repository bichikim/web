import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import {expect, type Page, test} from 'playwright/test'
import {createRoom, seatHeaders} from './fixtures'
import {type RoomLinks, type RoomTicket} from '../preview/network/protocol'

async function navigateToHash(page: Page, hash: string): Promise<void> {
  await page.evaluate(
    (nextHash) =>
      new Promise<void>((resolve) => {
        globalThis.addEventListener('hashchange', () => resolve(), {once: true})
        location.hash = nextHash
      }),
    hash,
  )
}

test('a browser-created room supports public observation and invitation entry', async ({
  context,
  page,
  request,
}) => {
  const home = await page.goto('/')
  expect(home?.headers()['content-security-policy']).toBe("frame-ancestors 'self'")
  expect(home?.headers()['x-frame-options']).toBe('SAMEORIGIN')
  const opening = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === '/api/rooms' && response.request().method() === 'POST',
  )
  await page.getByRole('button', {name: '대결방 만들기'}).click()
  const created = await opening
  expect(created.status()).toBe(201)
  const host: RoomTicket = await created.json()
  await expect(page).toHaveURL(/\?room=[A-Z2-9]{6}$/u)
  await expect(page.getByRole('button', {name: '상대 참전 링크 복사'})).toBeVisible()
  await expect(page.getByText('상대의 참가를 기다리는 중')).toBeVisible()

  const links = await request.get(`/api/rooms/${host.code}/links`, {headers: seatHeaders(host)})
  await expect(links).toBeOK()
  const {invitationPath}: RoomLinks = await links.json()
  if (invitationPath === undefined) {
    throw new Error('The created room is missing its opponent invitation.')
  }

  const visitor = await context.newPage()
  await visitor.goto(`/?room=${host.code}`)
  await expect(visitor.getByText('참전하려면 받은 초대 링크를 여세요.')).toBeVisible()
  await visitor.getByRole('button', {name: '관전하기'}).click()
  await expect(visitor.getByRole('heading', {name: '관전 중'})).toBeVisible()
  await expect(visitor.getByText('플레이어 참가 대기 중')).toBeVisible()

  await visitor.goto(invitationPath)
  await expect(visitor.getByRole('region', {name: '결투 전장'})).toBeVisible()
  await expect(visitor.getByRole('heading', {name: '관전 중'})).toHaveCount(0)
})

test('a replacement participant link opens while the earlier claim is pending', async ({
  baseURL,
  page,
  request,
}) => {
  const {links, wizard} = await createRoom(request)
  const valid = new URL(links.invitationPath, baseURL)
  const invalid = new URL(valid)
  const invalidKey = 'invalid-player-key'
  invalid.hash = `player=${invalidKey}`
  const release = Promise.withResolvers<void>()
  const claimPath = `**/api/rooms/${wizard.code}/claim`
  await page.route(claimPath, async (route) => {
    if (route.request().postDataJSON().key === invalidKey) {
      await release.promise
    }
    await route.continue()
  })

  try {
    const pending = page.waitForRequest(claimPath)
    await page.goto(invalid.href)
    await pending
    await navigateToHash(page, valid.hash)
  } finally {
    release.resolve()
  }

  await expect(page.getByRole('button', {name: /주문 확정/u})).toBeEnabled()
  await expect(page.getByText('이 대결방의 참전 링크를 확인하세요.')).toHaveCount(0)
  await expect(page).toHaveURL(new URL(`/?room=${wizard.code}`, baseURL).href)
})

test('a saved seat response cannot replace a newer participant link', async ({
  baseURL,
  page,
  request,
}) => {
  const {links, wizard} = await createRoom(request)
  const participant = new URL(links.invitationPath, baseURL)
  await page.goto(links.playerPath)
  await expect(page.getByText('상대의 참가를 기다리는 중')).toBeVisible()
  const seatPath = `**/api/rooms/${wizard.code}/seat`
  const release = Promise.withResolvers<void>()
  await page.route(seatPath, async (route) => {
    await release.promise
    await route.continue()
  })

  const savedSeat = page.waitForResponse(seatPath)
  const submit = page.getByRole('button', {name: /주문 확정/u})
  try {
    const started = page.waitForRequest(seatPath)
    await page.reload()
    await started
    await navigateToHash(page, participant.hash)
    await expect(submit).toBeVisible()
  } finally {
    release.resolve()
  }

  const response = await savedSeat
  expect(response.ok()).toBe(true)
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => resolve())
      }),
  )
  await expect(submit).toBeEnabled()
  await expect(page.getByRole('heading', {name: '내 시점 보기'})).toHaveCount(0)
})

test('a participant link uses its own room instead of the edited invitation field', async ({
  baseURL,
  page,
  request,
}) => {
  const {links, wizard} = await createRoom(request)
  const otherRoom = await createRoom(request)
  const participant = new URL(links.invitationPath, baseURL)
  const address = new URL(`/?room=${wizard.code}`, baseURL)
  await page.goto(address.href)
  await page.getByRole('textbox', {name: '방 코드'}).fill(otherRoom.wizard.code)
  await navigateToHash(page, participant.hash)

  await expect(page.getByRole('button', {name: /주문 확정/u})).toBeEnabled()
  await expect(page).toHaveURL(address.href)
})

test('MCP and a browser hand over the same seat while spectators see public state', async ({
  baseURL,
  context,
  page,
  request,
}) => {
  const {links, wizard} = await createRoom(request)
  const participant = new URL(links.invitationPath, baseURL)
  const playerKey = new URLSearchParams(participant.hash.slice(1)).get('player')
  const observer = await context.newPage()
  const agent = new Client({name: 'castline-e2e', version: '1.0.0'})
  await agent.connect(new StreamableHTTPClientTransport(new URL('/mcp', baseURL)))

  try {
    await observer.goto(links.watchPath)
    await expect(observer.getByRole('heading', {name: '관전 중'})).toBeVisible()
    await expect(observer.getByText('플레이어 참가 대기 중')).toBeVisible()
    const joined = await agent.callTool({
      arguments: {playerKey, roomCode: wizard.code},
      name: 'join_room',
    })
    expect(joined.isError).toBeFalsy()
    const {access, links: opponentLinks} = joined.structuredContent as {
      access: {roomCode: string; seatToken: string}
      links: {playerUrl: string}
    }
    expect(opponentLinks.playerUrl).not.toBe(participant.href)
    const ordered = await agent.callTool({
      arguments: {...access, revision: 0, source: "// private tactic\ncast('fire-bolt','enemy')"},
      name: 'submit_order',
    })
    expect(ordered.isError).toBeFalsy()

    await page.goto(`/?room=${wizard.code}`)
    await expect(page.getByRole('heading', {name: '관전 중'})).toBeVisible()
    await page.goto(participant.href)
    await expect(page.getByRole('alert')).toHaveText('이 대결방의 참전 링크를 확인하세요.')
    await page.goto(opponentLinks.playerUrl)
    await expect(page.getByRole('heading', {name: '내 시점 보기'})).toBeVisible()
    const submit = page.getByRole('button', {name: /주문 확정/u})
    await expect(submit).toHaveCount(0)
    await page.getByRole('button', {name: '조작 이어받기'}).click()
    await expect(submit).toBeDisabled()
    const denied = await agent.callTool({
      arguments: {...access, revision: 0, source: ''},
      name: 'submit_order',
    })
    expect(denied.isError).toBe(true)
    expect(JSON.stringify(denied.structuredContent)).toContain('보기 전용')
    const order = await request.post(`/api/rooms/${wizard.code}/submit`, {
      data: {revision: 0, source: ''},
      headers: seatHeaders(wizard),
    })
    await expect(order).toBeOK()
    const log = observer.locator('[aria-label="전투 기록"]')
    await expect(log.getByText('주황 · 불 볼트 발사 → 청록 가운데', {exact: true})).toBeVisible()
    await expect(observer.getByRole('button', {name: /주문 확정/u})).toHaveCount(0)
    await expect(log.getByText('private tactic')).toHaveCount(0)
  } finally {
    await agent.close()
  }
})

test('leaving a duel releases its arena and practice mounts a new one', async ({page, request}) => {
  const {links} = await createRoom(request)
  await page.goto(links.invitationPath)
  const arena = page.getByRole('region', {name: '결투 전장'})
  const canvas = arena.getByLabel(/마법 결투 전장/u)
  await expect(canvas).toBeVisible()
  await expect(arena.getByRole('status')).toHaveCount(0, {timeout: 15_000})

  await page.getByRole('button', {name: '방 나가기'}).click()
  await expect(arena).toHaveCount(0)
  await page.getByRole('button', {name: '로컬 연습'}).click()
  await expect(arena.getByRole('region', {name: '연습 상대'})).toBeVisible()
  await expect(canvas).toBeVisible()
  await expect(arena.getByRole('status')).toHaveCount(0, {timeout: 15_000})
})

test('the browser loads the saved base tactic when it regains control of its seat', async ({
  baseURL,
  page,
  request,
}) => {
  const {links, wizard} = await createRoom(request)
  const invitation = new URL(links.invitationPath, baseURL)
  const room = `/api/rooms/${wizard.code}`
  const claim = page.waitForResponse((response) => response.url().endsWith(`${room}/claim`))
  await page.goto(invitation.href)
  await expect(page.getByRole('button', {name: /주문 확정/u})).toBeEnabled()
  const ticket: RoomTicket = await (await claim).json()
  const own = await request.get(`${room}/links`, {headers: seatHeaders(ticket)})
  await expect(own).toBeOK()
  const recovery: RoomLinks = await own.json()
  const key = new URLSearchParams(new URL(recovery.playerPath, baseURL).hash.slice(1)).get('player')

  const recovered = await request.post(`${room}/claim`, {data: {key}})
  await expect(recovered).toBeOK()
  const headers = seatHeaders(await recovered.json())
  await expect(await request.post(`${room}/control`, {data: {}, headers})).toBeOK()
  const takeControl = page.getByRole('button', {name: '조작 이어받기'})
  await expect(takeControl).toBeEnabled()

  const base = "function main() { cast('fire-bolt', 'enemy') }"
  await expect(
    await request.post(`${room}/submit`, {data: {base, revision: 0, source: ''}, headers}),
  ).toBeOK()
  await takeControl.click()
  await page.getByText('기본 전술 코드', {exact: true}).click()
  await expect(page.getByRole('textbox', {name: '한 판 동안 사용할 TypeScript'})).toHaveValue(base)
})
