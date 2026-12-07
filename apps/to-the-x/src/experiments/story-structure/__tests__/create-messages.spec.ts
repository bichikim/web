import {describe, expect, it} from 'vitest'
import {createMessages} from '../create-messages'
import {randomStructure} from '../random-structure'
import {composeContext} from '../compose-context'
import {contextDraft} from '../context-draft'
import {DEFAULT_PLAYER} from '../../../game/events/player-context'

describe('createMessages', () => {
  it('should send the whole editable structure including optional outcomes and common effects', () => {
    const structure = randomStructure(7, 'rescue')
    const draft = {...contextDraft(7, 'rescue'), locationName: '테스트 행성'}
    const context = composeContext(draft, DEFAULT_PLAYER)
    if (context === null) {
      throw new Error('Expected a valid context')
    }
    const messages = createMessages(structure, context)
    const input = JSON.parse(messages[1].content)
    expect(input).toEqual({context, structure})
    expect(input.context.locationName).toBe('테스트 행성')
    expect(input.context.player.scale).toEqual({maximum: 10, minimum: 0})
    expect(input.context.storyType).toEqual({id: 'rescue', name: '구조'})
    expect(input.context.resolutionMethod).toMatchObject({id: draft.task})
    expect(input.context).not.toHaveProperty('task')
    expect(input.structure).not.toHaveProperty('background')
    expect(input.structure).not.toHaveProperty('risk')
    expect(input.context).not.toHaveProperty('facts')
    expect(input.context).not.toHaveProperty('seed')
    expect(messages[0].content).toContain('선택')
    expect(messages[0].content).toContain('임의로 추가하지')
  })
})
