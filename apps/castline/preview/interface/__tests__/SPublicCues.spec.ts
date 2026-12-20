/** @vitest-environment jsdom */
import {render} from '@solidjs/web'
import {flush} from 'solid-js'
import {afterEach, describe, expect, it} from 'vitest'
import {createDuel, resolvePhase} from '../../duel/resolve-phase'
import {type Order} from '../../duel/types'
import {SPublicCues} from '../SPublicCues'

const cast = (id: string, ...args: unknown[]): Order => ({args, id})
let dispose: (() => void) | undefined

afterEach(() => {
  dispose?.()
  document.body.innerHTML = ''
})

describe('SPublicCues casting area spell', () => {
  it('should not label a casting volcanic eruption as a projectile', () => {
    const result = resolvePhase(createDuel(), null, cast('volcanic-eruption', 'enemy', 'front'))
    if (!result.ok) {
      throw new Error(result.message)
    }
    const {duel} = result
    expect(duel.casting.map(({id, projectile}) => ({id, projectile}))).toEqual([
      {id: 'volcanic-eruption', projectile: false},
    ])
    expect(duel.flying).toEqual([])

    const root = document.createElement('div')
    document.body.append(root)
    dispose = render(() => SPublicCues({duel, side: 'wizard'}), root)
    flush()

    const panel = root.querySelector('[aria-label="공개 시전 단서"]')
    expect(panel?.textContent).toContain('화산 폭발 캐스팅 중')
    expect(panel?.textContent).not.toContain('투사체')
  })
})
