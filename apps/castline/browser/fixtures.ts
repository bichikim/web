import {type APIRequestContext, expect} from 'playwright/test'
import {type RoomLinks, type RoomTicket} from '../preview/network/protocol'

export const seatHeaders = (seat: RoomTicket) => ({authorization: `Bearer ${seat.token}`})

export async function createRoom(request: APIRequestContext) {
  const created = await request.post('/api/rooms', {data: {}})
  await expect(created).toBeOK()
  const wizard: RoomTicket = await created.json()
  const response = await request.get(`/api/rooms/${wizard.code}/links`, {
    headers: seatHeaders(wizard),
  })
  await expect(response).toBeOK()
  const links: RoomLinks = await response.json()
  const {invitationPath} = links
  if (!invitationPath) {
    throw new Error('The created room is missing its opponent invitation.')
  }
  return {links: {...links, invitationPath}, wizard}
}
