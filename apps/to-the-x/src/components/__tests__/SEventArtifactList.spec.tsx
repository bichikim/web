/** @vitest-environment jsdom */
import {render, within} from '@solidjs/testing-library'
import {describe, expect, it} from 'vitest'
import {SEventArtifactList} from '../SEventArtifactList'

describe('SEventArtifactList', () => {
  it('should show all approved names and keep exploration and facility functions in separate columns', () => {
    const view = render(() => <SEventArtifactList />)
    const table = view.getByRole('table')
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((entry) => entry.textContent),
    ).toEqual(['아티팩트', '탐사', '시설 운영'])
    expect(
      within(table)
        .getAllByRole('rowheader')
        .map((entry) => entry.textContent),
    ).toEqual([
      '소형 정찰 드론',
      '지층 스캐너',
      '자동언어 번역기',
      '고대 언어 번역기',
      '환경 격리 장비',
      '생명 신호 탐지기',
      'AI 보조 로봇',
      '보조 AI 에이전트',
      '의료 보조 장치',
      '표본 봉인 장치',
    ])
    const drone = within(table).getByRole('rowheader', {name: '소형 정찰 드론'}).closest('tr')!
    expect(within(drone).getAllByRole('cell')[1].textContent).toBe('—')
    const sealer = within(table).getByRole('rowheader', {name: '표본 봉인 장치'}).closest('tr')!
    const cells = within(sealer).getAllByRole('cell')
    expect(cells[0].textContent).toContain('탐사에서 채집한 표본')
    expect(cells[1].textContent).toContain('시설에서 취급하는 표본')
    expect(cells[0].textContent).not.toContain('교차 오염')
  })
})
