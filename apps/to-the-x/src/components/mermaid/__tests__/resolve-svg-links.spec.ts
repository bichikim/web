/** @vitest-environment jsdom */
import {describe, expect, it} from 'vitest'
import {resolveSvgLinks} from '../resolve-svg-links'

describe('resolveSvgLinks', () => {
  it('should resolve relative and application node links while retaining graph geometry', () => {
    const svg = resolveSvgLinks({
      source: 'colony/metal.md',
      svg: '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 300 100"><a xlink:href="alloy.md"><g><text>합금</text></g></a><a href="#/encyclopedia/colony/resource-state"><text>보유 금속</text></a></svg>',
    })
    expect(svg).not.toBeNull()
    const links = [...(svg?.querySelectorAll('a') ?? [])]
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '#/encyclopedia/colony/alloy',
      '#/encyclopedia/colony/resource-state',
    ])
    expect(links.map((link) => link.getAttribute('aria-label'))).toEqual(['합금', '보유 금속'])
    expect(links.every((link) => link.getAttribute('tabindex') === '0')).toBe(true)
    expect(svg?.getAttribute('viewBox')).toBe('0 0 300 100')
  })
  it('should retain node labels without links for unsupported destinations', () => {
    const svg = resolveSvgLinks({
      source: 'colony/metal.md',
      svg: '<svg xmlns="http://www.w3.org/2000/svg"><a href="javascript:alert(1)"><text>실행</text></a><a href="missing.md"><text>없는 문서</text></a></svg>',
    })
    expect(svg?.querySelectorAll('a')).toHaveLength(0)
    expect(svg?.textContent).toBe('실행없는 문서')
  })
  it('should accept Mermaid HTML fragments with unbound xlink prefixes', () => {
    const svg = resolveSvgLinks({
      source: 'colony/metal.md',
      svg: '<svg><a xlink:href="alloy.md"><text>합금</text></a></svg>',
    })
    expect(svg?.querySelector('a')?.getAttribute('href')).toBe('#/encyclopedia/colony/alloy')
  })
  it('should reject results without a diagram', () => {
    expect(resolveSvgLinks({source: 'colony/metal.md', svg: '<div>error</div>'})).toBeNull()
  })
})
