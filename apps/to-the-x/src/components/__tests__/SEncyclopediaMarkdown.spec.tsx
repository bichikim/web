/** @vitest-environment jsdom */
import {render, waitFor} from '@solidjs/testing-library'
import mermaid from 'mermaid'
import {fromMarkdown} from 'mdast-util-from-markdown'
import {describe, expect, it, vi} from 'vitest'
import {SEncyclopediaMarkdown} from '../SEncyclopediaMarkdown'

vi.mock('mermaid', () => ({
  default: {
    initialize: vi.fn(),
    render: vi.fn(async (_id: string, definition: string) => {
      if (definition === 'invalid') {
        throw new Error('Invalid diagram')
      }
      return {
        svg: '<svg xmlns="http://www.w3.org/2000/svg"><a href="population.md"><text>인구</text></a></svg>',
      }
    }),
  },
}))

describe('SEncyclopediaMarkdown', () => {
  it('should display bundled illustrations and omit external image requests', () => {
    const nodes = fromMarkdown(
      '![멸망의 공포](../images/fear-pressure.png) ![외부](https://example.com/image.png)',
    ).children
    const view = render(() => (
      <SEncyclopediaMarkdown nodes={nodes} source="colony/buffs-debuffs.md" />
    ))
    expect(view.getByAltText('멸망의 공포').getAttribute('src')).toContain('fear-pressure.png')
    expect(view.container.querySelectorAll('img')).toHaveLength(1)
    expect(view.container.textContent).toContain('외부')
  })
  it('should render the artifact catalog from a Markdown block instead of showing its source', () => {
    const nodes = fromMarkdown('```event-artifacts\n```').children
    const view = render(() => <SEncyclopediaMarkdown nodes={nodes} source="events/artifacts.md" />)
    expect(view.getByRole('table')).toBeDefined()
    expect(view.getByRole('rowheader', {name: '고대 언어 번역기'})).toBeDefined()
    expect(view.container.querySelector('pre')).toBeNull()
  })
  it('should render headings, paragraphs, lists and emphasis as Solid elements', () => {
    const nodes = fromMarkdown('## 생산 증폭\n\n설비로 **생산량** 증가\n\n- 물\n- 식량').children
    const view = render(() => <SEncyclopediaMarkdown nodes={nodes} source="colony/production.md" />)
    expect(view.getByRole('heading', {name: '생산 증폭'}).tagName).toBe('H3')
    expect(view.getAllByRole('paragraph')[0].textContent).toBe('설비로 생산량 증가')
    expect(view.getAllByRole('paragraph')[0].querySelector('strong')?.textContent).toBe('생산량')
    expect(view.getAllByRole('listitem').map((item) => item.textContent)).toEqual(['물', '식량'])
  })
  it('should resolve Markdown links without treating raw HTML or unsupported URLs as interactive markup', () => {
    const nodes = fromMarkdown(
      '[자연 자원 생산](natural-production.md) [설비](#/encyclopedia/facilities/farm)\n\n' +
        '[없는 문서](missing.md) [실행](javascript:alert)\n\n<script>alert(1)</script>',
    ).children
    const view = render(() => <SEncyclopediaMarkdown nodes={nodes} source="colony/food.md" />)
    expect(view.getByRole('link', {name: '자연 자원 생산'}).getAttribute('href')).toBe(
      '#/encyclopedia/colony/natural-production',
    )
    expect(view.getByRole('link', {name: '설비'}).getAttribute('href')).toBe(
      '#/encyclopedia/facilities/farm',
    )
    expect(view.getAllByRole('link')).toHaveLength(2)
    expect(view.container.querySelector('script')).toBeNull()
    expect(view.container.textContent).toContain('<script>alert(1)</script>')
  })
  it('should render Mermaid blocks with navigable document nodes', async () => {
    const nodes = fromMarkdown('```mermaid\nflowchart LR\nA[인구] --> B[승무원]\n```').children
    const view = render(() => <SEncyclopediaMarkdown nodes={nodes} source="colony/production.md" />)
    const link = await view.findByRole('link', {name: '인구'})
    expect(link.getAttribute('href')).toBe('#/encyclopedia/colony/population')
    expect(link.getAttribute('tabindex')).toBe('0')
    expect(view.getByRole('group', {name: '변형 경로'}).querySelector('svg')).not.toBeNull()
    expect(view.container.querySelector('pre')).toBeNull()
  })
  it('should preserve ordinary code and invalid Mermaid as readable source', async () => {
    const nodes = fromMarkdown('```mermaid\ninvalid\n```\n\n```ts\nA -> B\n```').children
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const view = render(() => <SEncyclopediaMarkdown nodes={nodes} />)
    await vi.dynamicImportSettled()
    await waitFor(() =>
      expect(warning).toHaveBeenCalledWith('백과사전 그래프 렌더링 실패', expect.any(Error)),
    )
    expect(mermaid.render).toHaveBeenCalledWith(expect.any(String), 'invalid')
    await waitFor(() => {
      expect([...view.container.querySelectorAll('pre')].map((node) => node.textContent)).toEqual([
        'invalid',
        'A -> B',
      ])
    })
    expect(view.queryByRole('group', {name: '변형 경로'})).toBeNull()
    warning.mockRestore()
  })
})
