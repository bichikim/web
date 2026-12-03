/* eslint-disable no-magic-numbers -- HTTP statuses for replay delivery. */
import {type ServerResponse} from 'node:http'
import {pipeline} from 'node:stream/promises'
import {type Side} from '../duel/types'
import {type HostResourceBudget} from './host-resource-budget'
import {type ReplaySummary} from './protocol'
import {type ReplayArchive} from './replay'
import {callerNetwork, json, jsonHeaders} from './transport'

const MAX_CACHED_REPLAYS_PER_SIDE = 16
const MAX_CACHED_REPLAY_BYTES = 256 * 1_024
const REPLAY_TRANSFER_MS = 15_000

export const replayReadLimited = '리플레이 요청이 많습니다. 잠시 뒤 다시 시도하세요.'

export class ReplayResponses {
  private readonly cached: Record<Side, Map<ReplaySummary, Buffer>> = {
    opponent: new Map(),
    wizard: new Map(),
  }
  private readonly resources: HostResourceBudget

  constructor(resources: HostResourceBudget) {
    this.resources = resources
  }

  async send(
    archive: ReplayArchive,
    side: Side,
    id: string | null,
    response: ServerResponse,
  ): Promise<void> {
    const matches = archive.list()
    const match = id === null ? matches[0] : matches.find((match) => match.id === Number(id))
    if (!match) {
      json(response, 404, {message: '완료된 대결 기록을 찾을 수 없습니다.'})
      return
    }

    const caller = callerNetwork(response.req.socket.remoteAddress)
    const release = this.resources.reserve(caller, 'download')
    if (release === null) {
      json(response, 429, {message: replayReadLimited})
      return
    }
    try {
      if (!this.resources.admitReplayRead(caller, performance.now())) {
        response.setHeader('Retry-After', '1')
        json(response, 429, {message: replayReadLimited})
        return
      }
      const body = this.payload(archive, side, match)
      response.writeHead(200, {...jsonHeaders, 'content-length': body.byteLength})
      await pipeline([body], response, {signal: AbortSignal.timeout(REPLAY_TRANSFER_MS)})
    } finally {
      release()
    }
  }

  private payload(archive: ReplayArchive, side: Side, match: ReplaySummary): Buffer {
    const cache = this.cached[side]
    const retained = cache.get(match)
    if (retained !== undefined) {
      return retained
    }

    const body = Buffer.from(JSON.stringify(archive.read(side, {id: match.id})))
    if (body.byteLength <= MAX_CACHED_REPLAY_BYTES) {
      if (cache.size >= MAX_CACHED_REPLAYS_PER_SIDE) {
        const oldest = cache.keys().next().value
        if (oldest !== undefined) {
          cache.delete(oldest)
        }
      }
      cache.set(match, body)
    }
    return body
  }
}
