import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import {expect, test} from 'playwright/test'
import {type RoomLinks, type RoomTicket} from '../preview/network/protocol'
import {seatHeaders} from './fixtures'

test('a deployed duel shows an agent joining and leaving the opponent seat', async ({
  baseURL,
  page,
  request,
}) => {
  await page.goto('/')
  const roomCreated = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === '/api/rooms' && response.request().method() === 'POST',
  )
  await page.getByRole('button', {name: '대결방 만들기'}).click()
  const wizard: RoomTicket = await (await roomCreated).json()
  const response = await request.get(`/api/rooms/${wizard.code}/links`, {
    headers: seatHeaders(wizard),
  })
  const {invitationPath}: RoomLinks = await response.json()
  const invitation = new URL(invitationPath ?? '', baseURL)
  const playerKey = new URLSearchParams(invitation.hash.slice(1)).get('player')
  expect(playerKey).toBeTruthy()

  const agent = new Client({name: 'castline-postgres-e2e', version: '1.0.0'})
  await agent.connect(new StreamableHTTPClientTransport(new URL('/mcp', baseURL)))
  try {
    const joined = await agent.callTool({
      arguments: {playerKey, roomCode: wizard.code},
      name: 'join_room',
    })
    expect(joined.isError).toBeFalsy()
    const {access} = joined.structuredContent as {access: {roomCode: string; seatToken: string}}
    await page.getByRole('button', {exact: true, name: '넘기기'}).click()
    await expect(page.getByText('상대가 주문을 고르는 중', {exact: true})).toBeVisible()
    const left = await agent.callTool({arguments: access, name: 'leave_room'})
    expect(left.isError).toBeFalsy()
    await expect(
      page.getByText('상대가 연결을 끊었습니다. 복귀를 기다리는 중입니다.'),
    ).toBeVisible()
  } finally {
    await agent.close()
  }
})

test('a scheduled SSE renewal keeps the joined duel available', async ({
  baseURL,
  page,
  request,
}) => {
  test.setTimeout(70_000)
  await page.goto('/')
  const opening = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === '/api/rooms' && response.request().method() === 'POST',
  )
  await page.getByRole('button', {name: '대결방 만들기'}).click()
  const wizard: RoomTicket = await (await opening).json()
  const links = await request.get(`/api/rooms/${wizard.code}/links`, {headers: seatHeaders(wizard)})
  const {invitationPath}: RoomLinks = await links.json()
  const invitation = new URL(invitationPath ?? '', baseURL)
  const key = new URLSearchParams(invitation.hash.slice(1)).get('player')
  await expect(await request.post(`/api/rooms/${wizard.code}/claim`, {data: {key}})).toBeOK()
  await expect(page.getByRole('button', {exact: true, name: '넘기기'})).toBeEnabled()

  await page.evaluate(() => {
    const disruptions: string[] = []
    const observer = new MutationObserver(() => {
      if (document.body.innerText.includes('연결이 끊겼습니다. 다시 연결하는 중입니다.')) {
        disruptions.push('own connection')
      }
    })
    observer.observe(document.body, {characterData: true, childList: true, subtree: true})
    globalThis.addEventListener('pagehide', () => observer.disconnect(), {once: true})
    Object.assign(globalThis, {castlineDisruptions: disruptions})
  })
  const renewed = await page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === `/api/rooms/${wizard.code}/events` && response.ok(),
    {timeout: 60_000},
  )
  expect(renewed.headers()['content-type']).toContain('text/event-stream')
  expect((await renewed.request().allHeaders())['last-event-id']).toBeTruthy()
  await expect(page.getByRole('button', {exact: true, name: '넘기기'})).toBeEnabled()
  const disruptions = await page.evaluate(() => Reflect.get(globalThis, 'castlineDisruptions'))
  expect(disruptions).toEqual([])
})
