/* eslint-disable no-magic-numbers -- HTTP statuses and connection limits for the deployment. */
import {type IncomingMessage, type ServerResponse} from 'node:http'
import {isMainThread} from 'node:worker_threads'
import postgres from 'postgres'
import {createPostgresRooms} from './postgres-rooms'
import {createRoomHandler} from './server'
import {acceptVercelPeer, json, sameOriginFrameHeaders} from './transport'

function buildHandler() {
  const connection = process.env.CASTLINE_DATABASE_URL
  if (!connection) {
    throw new Error('CASTLINE_DATABASE_URL is required.')
  }
  const scope = process.env.CASTLINE_ENVIRONMENT === 'production' ? 'production' : 'preview'
  const connect = () =>
    postgres(connection, {
      // eslint-disable-next-line eslint-js/camelcase -- Postgres.js option name.
      connect_timeout: 5,
      // eslint-disable-next-line eslint-js/camelcase -- Postgres.js option name.
      idle_timeout: 10,
      max: 6,
      prepare: false,
    })
  return createRoomHandler(new URL(import.meta.url), undefined, {
    store: createPostgresRooms(connect(), scope, connect),
  })
}

let rooms: ReturnType<typeof buildHandler> | undefined

export default async function handler(
  request: IncomingMessage,
  response: ServerResponse,
): Promise<void> {
  const deployed = process.env.VERCEL === '1' || process.env.CASTLINE_ENVIRONMENT !== undefined
  if (deployed && !acceptVercelPeer(request)) {
    json(response, 403, {message: 'Castline 배포 주소에서 요청하세요.'})
    return
  }
  for (const [name, value] of Object.entries(sameOriginFrameHeaders)) {
    response.setHeader(name, value)
  }
  try {
    rooms ??= buildHandler()
    if (!(await rooms(request, response))) {
      json(response, 404, {message: '요청한 주소를 찾을 수 없습니다.'})
    }
  } catch (error) {
    console.error('Castline server', error)
    if (response.headersSent) {
      response.destroy()
    } else {
      json(response, 503, {message: '대결방 요청을 처리할 수 없습니다.'})
    }
  }
}

if (!isMainThread) {
  await import('../tactics/server-thread.ts')
}
