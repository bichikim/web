import {expect, it} from 'vitest'
import {decodeWorkerResponse, encodeWorkerValue} from '../worker-wire'

it('should decode checkpoint maps, signed zero, and explicitly undefined entries', () => {
  const response = {
    frame: {
      state: {
        history: [undefined, -0, new Map([['blend', {elapsed: undefined, weight: -0}]])],
        physicsRelease: undefined,
      },
    },
    id: 4,
    kind: 'produced',
  }
  expect(decodeWorkerResponse(JSON.stringify(response, encodeWorkerValue))).toStrictEqual(response)
})

it('should retain ordinary JSON properties with names shared by the wire format', () => {
  const source = JSON.stringify({
    id: 4,
    kind: 'reset',
    metadata: {
      ['__proto__']: {__poffoUndefined: true},
      tag: {__poffoMap: [], label: 'literal'},
    },
  })
  expect(decodeWorkerResponse(source)).toStrictEqual({
    id: 4,
    kind: 'reset',
    metadata: {
      ['__proto__']: undefined,
      tag: {__poffoMap: [], label: 'literal'},
    },
  })
})
