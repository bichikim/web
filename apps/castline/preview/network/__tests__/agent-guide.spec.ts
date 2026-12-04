import {describe, expect, it} from 'vitest'
import {agentGuide} from '../agent-guide'

describe('agentGuide', () => {
  it('should retain the rules and optional data when adding a room reference', () => {
    const invite = {code: 'ABCDEF', url: 'https://castline.example/?room=ABCDEF'}
    const publicGuide = agentGuide()
    const invitedGuide = agentGuide(invite)
    expect(invitedGuide).toContain('[대결방 열기](https://castline.example/?room=ABCDEF)')
    expect(invitedGuide.replace(/\n\n\[대결방 열기\][^\n]+/u, '')).toBe(publicGuide)
    expect(publicGuide).toContain('## 전체 판정 데이터')
    expect(agentGuide(undefined, false)).not.toContain('## 전체 판정 데이터')
    expect(agentGuide(undefined, false)).toContain('## 전체 주문 목록')
  })
})
