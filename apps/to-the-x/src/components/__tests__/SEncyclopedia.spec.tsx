/** @vitest-environment jsdom */
import {render, screen, within} from '@solidjs/testing-library'
import {createSignal, flush} from 'solid-js'
import {afterEach, beforeEach, expect, it, vi} from 'vitest'
import {SEncyclopedia} from '../SEncyclopedia'
import type {EncyclopediaLocation} from '../encyclopedia-location'

beforeEach(() =>
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  ),
)
afterEach(() => vi.unstubAllGlobals())

it('should expose the event tab and update real Markdown articles when the route changes', () => {
  const [location, setLocation] = createSignal<EncyclopediaLocation>({
    section: 'events',
    topic: 'overview',
  })
  render(() => <SEncyclopedia location={location()} />)
  expect(
    within(screen.getByRole('navigation', {name: '백과사전 분류'})).getByRole('link', {
      name: '이벤트',
    }),
  ).toHaveAttribute('aria-current', 'page')
  expect(screen.getByRole('heading', {level: 2, name: '이벤트'})).toBeInTheDocument()
  expect(
    within(screen.getByRole('navigation', {name: '이벤트'})).getByRole('link', {name: '조합법'}),
  ).toHaveAttribute('href', '#/encyclopedia/events/composition')
  setLocation({section: 'events', topic: 'outcomes'})
  flush()
  expect(screen.getByRole('heading', {level: 2, name: '결과'})).toBeInTheDocument()
  expect(screen.getByText(/실패와 중간 결과는 이벤트마다 선택적으로/)).toBeInTheDocument()
  setLocation({section: 'colony', topic: 'population'})
  flush()
  expect(screen.getByRole('link', {name: '기본 개념'})).toHaveAttribute('aria-current', 'page')
  expect(screen.getByRole('heading', {level: 2, name: '인구'})).toBeInTheDocument()
  expect(
    within(screen.getByRole('navigation', {name: '백과사전 분류'})).getAllByRole('link'),
  ).toHaveLength(5)
})

it('should show status effects as a top-level tab rather than a basic concept', () => {
  const [location, setLocation] = createSignal<EncyclopediaLocation>({
    section: 'colony',
    topic: 'population',
  })
  render(() => <SEncyclopedia location={location()} />)
  const tabs = screen.getByRole('navigation', {name: '백과사전 분류'})
  expect(
    within(tabs)
      .getAllByRole('link')
      .map((link) => link.textContent),
  ).toEqual(['시설 목록', '모함', '기본 개념', '이벤트', '버프·디버프'])
  expect(
    within(screen.getByRole('navigation', {name: '기본 개념 목록'})).queryByRole('link', {
      name: /버프/u,
    }),
  ).toBeNull()
  expect(within(tabs).getByRole('link', {name: '버프·디버프'})).toHaveAttribute(
    'href',
    '#/encyclopedia/effects',
  )
  setLocation({section: 'effects', topic: 'overview'})
  flush()
  expect(within(tabs).getByRole('link', {name: '버프·디버프'})).toHaveAttribute(
    'aria-current',
    'page',
  )
  const article = screen.getByRole('region', {name: '버프·디버프'})
  expect(
    within(article).getByRole('heading', {level: 2, name: '버프·디버프 정의'}),
  ).toBeInTheDocument()
  expect(within(article).queryByRole('heading', {name: '디버프 목록'})).toBeNull()
  expect(within(article).queryByRole('heading', {name: '멸망의 공포'})).toBeNull()
  const effects = screen.getByRole('navigation', {name: '버프·디버프'})
  expect(
    within(effects)
      .getAllByRole('link')
      .map((link) => link.textContent),
  ).toEqual(['버프·디버프 정의', '멸망의 공포', '생태계 붕괴', '항성 폭주'])
  expect(within(effects).getByRole('link', {name: '멸망의 공포'})).toHaveAttribute(
    'href',
    '#/encyclopedia/effects/fear-of-extinction',
  )
  setLocation({section: 'effects', topic: 'fear-of-extinction'})
  flush()
  expect(within(article).getByRole('heading', {name: '멸망의 공포'})).toBeInTheDocument()
  expect(within(article).getByRole('img', {name: '멸망의 공포'}).getAttribute('src')).toContain(
    'fear-of-extinction',
  )
  expect(within(article).getByRole('link', {name: '인구'})).toHaveAttribute(
    'href',
    '#/encyclopedia/colony/population',
  )
})

it('should put the mothership article and module definitions in the same tab', () => {
  const [location, setLocation] = createSignal<EncyclopediaLocation>({
    building: null,
    kind: 'farm',
    planet: null,
    section: 'facilities',
  })
  render(() => <SEncyclopedia location={location()} />)
  const facilities = screen.getByRole('navigation', {name: '시설 목록'})
  expect(within(facilities).queryByRole('link', {name: /거주 환경 조절소/u})).toBeNull()
  expect(within(facilities).queryByRole('link', {name: /승무원 운용 시설/u})).toBeNull()
  const tabs = screen.getByRole('navigation', {name: '백과사전 분류'})
  expect(within(tabs).getByRole('link', {name: '모함'})).toHaveAttribute(
    'href',
    '#/encyclopedia/modules',
  )
  setLocation({kind: null, section: 'modules'})
  flush()
  const article = screen.getByRole('region', {name: /^모함$/u})
  expect(within(article).getByRole('heading', {level: 2, name: '모함'})).toBeInTheDocument()
  expect(
    within(article).getByRole('img', {name: '거주 링을 세 구간으로 증축한 모함'}),
  ).toHaveAttribute('src', expect.stringContaining('mothership'))
  setLocation({kind: 'solar', section: 'modules'})
  flush()
  expect(screen.getByRole('heading', {level: 2, name: '항성광 발전판'})).toBeInTheDocument()
  const modules = screen.getByRole('navigation', {name: '모함 모듈 목록'})
  expect(within(modules).getByRole('link', {name: '거주 구획'})).toHaveAttribute(
    'href',
    '#/encyclopedia/modules/habitat',
  )
  expect(screen.getByText(/설치 금속/u)).toBeInTheDocument()
  expect(screen.getByText('18')).toBeInTheDocument()
  setLocation({kind: 'cloning', section: 'modules'})
  flush()
  expect(screen.getByRole('heading', {level: 2, name: '클론 장치'})).toBeInTheDocument()
  expect(screen.getByText(/설치 합금/u)).toBeInTheDocument()
})
