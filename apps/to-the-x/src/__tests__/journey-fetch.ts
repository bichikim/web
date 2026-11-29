import {vi} from 'vitest'
import {acceptExplorationStory} from '../game/accept-exploration-story'
import {createGame} from '../game/create'
import type {JourneyReply} from '../game/journey-contract'
import {DEFAULT_JOURNEY_DAY, DEV_WORK_MILLISECONDS, monthMilliseconds} from '../game/journey-time'
import {executeOrder} from '../game/orders'
import {decodeSave} from '../game/save'
import type {GameState} from '../game/types'

export const mockJourneyFetch = () => {
  let state: GameState
  let revision = 0
  let pending: ((response: Response) => void) | undefined
  const reply = (token?: string, reason?: JourneyReply['reason']) =>
    Response.json({
      reason,
      snapshot: {
        clock: {
          cruise: {},
          dayMinutes: DEFAULT_JOURNEY_DAY,
          developmentSpeed: true,
          monthAt: Date.now() + monthMilliseconds(DEFAULT_JOURNEY_DAY),
          serverNow: Date.now(),
          workAt: Date.now() + DEV_WORK_MILLISECONDS,
        },
        revision,
        state,
      },
      token,
    } satisfies JourneyReply)
  const change = (next: GameState) => {
    state = next
    revision += 1
    pending?.(reply())
    pending = undefined
  }
  vi.stubGlobal('fetch', (_path: string, init?: RequestInit) => {
    if (init?.body === undefined) {
      const after = new URL(_path, 'http://localhost').searchParams.get('after')
      if (after !== String(revision) && state !== undefined) {
        return Promise.resolve(reply())
      }
      return new Promise<Response>((resolve) => {
        pending = resolve
      })
    }
    const command = JSON.parse(String(init.body))
    if (command.action?.kind === 'order') {
      const result = executeOrder(state, command.action.command)
      if (!result.ok) {
        return Promise.resolve(reply(undefined, result.reason))
      }
      change(result.state)
      return Promise.resolve(reply())
    }
    if (command.action?.kind === 'story') {
      const next = acceptExplorationStory(state, command.action.event, command.action.story)
      if (next === null) {
        return Promise.resolve(reply(undefined, 'unavailable'))
      }
      change(next)
      return Promise.resolve(reply())
    }
    change(command.legacy ? decodeSave(command.legacy)! : createGame(command))
    return Promise.resolve(reply('test-journey'))
  })
  return change
}
