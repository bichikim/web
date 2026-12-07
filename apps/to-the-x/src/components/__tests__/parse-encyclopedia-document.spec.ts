/** @vitest-environment jsdom */
import {describe, expect, it} from 'vitest'
import {parseEncyclopediaDocument} from '../parse-encyclopedia-document'

describe('parseEncyclopediaDocument', () => {
  it('should extract the title and preserve Markdown links in the summary', () => {
    const document = parseEncyclopediaDocument(
      '# 고갈형 자연 자원 생산\n\n최소량을 유지하는 [자연 자원 생산](natural-production.md)\n\n' +
        '## 완전 고갈\n\n생산 중단\n\n## 복원\n\n별도 복원 작업',
    )
    expect(document.title).toBe('고갈형 자연 자원 생산')
    expect(document.summary?.children).toContainEqual(
      expect.objectContaining({
        type: 'link',
        url: 'natural-production.md',
      }),
    )
    expect(document.sections.map((section) => section.heading.depth)).toEqual([2, 2])
    expect(document.sections[1].blocks).toEqual([
      expect.objectContaining({
        children: [expect.objectContaining({value: '별도 복원 작업'})],
        type: 'paragraph',
      }),
    ])
  })
  it('should keep introductory paragraphs and rich section content in document order', () => {
    const document = parseEncyclopediaDocument(
      '# 순환\n\n자원 재사용\n\n100%를 초과할 수 없음.\n\n' +
        '## 대상\n\n- **물**\n- 식량\n\n> 복구율은 설비에 따름',
    )
    expect(document.intro.map((node) => node.type)).toEqual(['paragraph'])
    expect(document.sections[0].blocks.map((node) => node.type)).toEqual(['list', 'blockquote'])
    const titleOnly = parseEncyclopediaDocument('# 빈 항목')
    expect(titleOnly.summary).toBeNull()
    expect(titleOnly.sections).toEqual([])
  })
  it('should reject missing titles and multiple top-level titles', () => {
    expect(() => parseEncyclopediaDocument('제목 없는 본문')).toThrow('제목')
    expect(() => parseEncyclopediaDocument('# 첫 제목\n\n# 둘째 제목')).toThrow('제목')
  })
})
