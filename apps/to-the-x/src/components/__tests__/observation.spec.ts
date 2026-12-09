import {createBeltGame} from '../../game/__tests__/fixtures/asteroids'
import {galaxyCatalog} from '../../game/generation/galaxy'
import {routeBetween} from '../../game/routes'
import {warpReach} from '../../game/warp-reach'
import {describe, expect, it} from 'vitest'
import {createGame} from '../../game/create'
import {discoverSystem} from '../../game/discovery'
import {copyGame} from '../../game/state'
import {deployedGame} from '../../game/__tests__/fixtures/crafts'
import {observation} from '../observation'
import {generateSystem} from '../../game/generation/universe'

describe('observation', () => {
  it('should show daily production after local consumption for each colony resource', () => {
    const state = createGame({cause: 'flare', seed: 731})
    const rows = observation(state, state.origin.planet, 'colony', 'production').rows
    expect(rows).toEqual(
      expect.arrayContaining([
        {label: '식량', value: '+0.1/일'},
        {label: '에너지', value: '+0.422/일'},
        {label: '금속', value: '+0.067/일'},
        {label: '합금', value: '+0.067/일'},
        {label: '소모품', value: '+0.1/일'},
      ]),
    )
  })

  it('should show signed shortages when a colony cannot produce food or power', () => {
    const state = copyGame(createGame({cause: 'flare', seed: 731}))
    state.planets[0].buildings = []
    const rows = observation(state, state.origin.planet, 'colony', 'production').rows
    expect(rows).toEqual(
      expect.arrayContaining([
        {label: '식량', value: '-0.233/일'},
        {label: '에너지', value: '-0.333/일'},
      ]),
    )
  })

  it.each(['system', 'colony'] as const)(
    'should show the planetary catastrophe countdown only under effects in the %s view',
    (view) => {
      const state = createGame({cause: 'flare', seed: 731})
      expect(
        observation(state, state.origin.planet, view, 'overview').rows.some((row) =>
          ['멸망의 공포', '항성 폭주', '환경 한계', '생활 보급'].includes(row.label),
        ),
      ).toBe(false)
      expect(observation(state, state.origin.planet, view, 'effects').rows).toEqual([
        expect.objectContaining({
          detail: '제거 불가',
          href: '#/encyclopedia/effects/fear-of-extinction',
          icon: expect.stringContaining('fear-of-extinction.png'),
          label: '멸망의 공포',
          value: '무한',
        }),
        expect.objectContaining({countdownMonths: 10, label: '항성 폭주', value: '300일'}),
      ])
    },
  )
  it('should aggregate only disclosed planetary effects in the galaxy and hide unknown effects', () => {
    const state = copyGame(createGame({cause: 'flare', seed: 731}))
    const home = state.planets.find((planet) => planet.id === state.origin.planet)!
    const groups = observation(state, state.origin.system, 'galaxy', 'effects').groups!
    expect(groups).toHaveLength(1)
    expect(groups[0]).toMatchObject({
      id: home.id,
      rows: [
        expect.objectContaining({label: '멸망의 공포'}),
        expect.objectContaining({label: '항성 폭주'}),
      ],
      title: home.name,
    })
    expect(observation(state, `star:${state.origin.system}`, 'system', 'effects').rows).toEqual([])
    home.surveyed = false
    state.discoveries[0].level = 2
    expect(observation(state, home.id, 'system', 'effects').rows).toEqual([])
    expect(observation(state, state.origin.system, 'galaxy', 'effects').groups).toEqual([])
  })
  it('should put an affected mothership in the same effect category without changing its overview', () => {
    const state = {
      ...createGame({cause: 'flare', seed: 731}),
      mothership: {kind: 'ready' as const},
      statusEffects: ['fear-of-extinction'] as const,
    }
    expect(
      observation(state, '', 'ship', 'overview').rows.some((row) => row.label === '멸망의 공포'),
    ).toBe(false)
    expect(observation(state, '', 'ship', 'effects').rows).toEqual([
      expect.objectContaining({label: '멸망의 공포'}),
    ])
  })
  it('should show a lava world with its equilibrium temperature while keeping resources hidden before survey', () => {
    const state = copyGame(createGame({cause: 'flare', seed: 731}))
    const world = generateSystem(state.seed, 's-5l')
    const lava = world.planets.find((planet) => planet.formation?.surface === 'lava')!
    expect(lava).toBeDefined()
    discoverSystem(state, world.star.system, 3, true)
    const reading = observation(state, lava.id, 'system', 'overview')
    expect(reading.rows).toContainEqual({label: '천체 유형', value: '용암 행성'})
    const period = reading.rows.find((row) => row.label === '공전 주기')!
    expect(Number.parseFloat(period.value)).toBeGreaterThan(0)
    expect(reading.rows).toContainEqual({
      label: '평형 온도',
      value: `${Math.round(lava.formation!.temperature)} K`,
    })
    expect(observation(state, lava.id, 'system', 'resources').rows).toEqual([])
  })
  it('should distinguish a black hole from its luminous companion without inventing a surface temperature', () => {
    const state = copyGame(createGame({cause: 'flare', seed: 731}))
    const primary = state.stars[0]
    primary.kind = 'black-hole'
    primary.luminosity = 0
    primary.temperature = 0
    primary.companions = [
      {
        age: 1,
        eccentricity: 0.1,
        id: `star:${primary.system}:1`,
        lifetime: 10,
        luminosity: 1,
        mass: 1,
        name: '동반성',
        orbit: 20,
        spectral: 'G',
        temperature: 5772,
      },
    ]
    expect(observation(state, `star:${primary.system}`, 'system', 'overview').rows).toContainEqual({
      label: '종류',
      value: '블랙홀',
    })
    expect(
      observation(state, `star:${primary.system}`, 'system', 'overview').rows.some(
        (row) => row.label === '표면 온도',
      ),
    ).toBe(false)
    expect(observation(state, primary.companions[0].id, 'system', 'overview')).toMatchObject({
      rows: expect.arrayContaining([
        {label: '종류', value: 'G형 주계열성'},
        {label: '궤도 거리', value: '20.00 AU'},
      ]),
      title: '동반성',
    })
  })
  it('should hide belt deposits until exploration and omit planetary housing and radius', () => {
    const state = copyGame(createBeltGame())
    const belt = state.planets.find((planet) => planet.belt !== undefined)!
    expect(belt).toBeDefined()
    const overview = observation(state, belt.id, 'system', 'overview')
    expect(overview.rows).toContainEqual({label: '천체 유형', value: '소행성대'})
    expect(
      overview.rows.some((row) =>
        ['거주 적합도', '생활 보급', '반지름', '개발 면적'].includes(row.label),
      ),
    ).toBe(false)
    expect(observation(state, belt.id, 'system', 'resources').rows).toEqual([])
    belt.surveyed = true
    expect(observation(state, belt.id, 'system', 'resources').rows).toContainEqual({
      label: '금속 광물',
      value: String(belt.deposits.metal),
    })
    expect(observation(state, belt.id, 'system', 'facilities').rows).toEqual([])
    const planets = state.planets.filter(
      (planet) =>
        planet.belt === undefined &&
        planet.satellite === undefined &&
        planet.system === belt.system,
    )
    expect(observation(state, `star:${belt.system}`, 'system', 'overview').rows).toContainEqual({
      label: '관측 행성',
      value: `${planets.length}개`,
    })
  })
  it('should omit absent drones and facilities but retain detected drones and empty resource quantities', () => {
    const state = copyGame(createGame({cause: 'flare', seed: 731}))
    const home = state.planets[0]
    home.drones = 'none'
    expect(
      observation(state, home.id, 'system', 'overview').rows.some((row) => row.label === '드론'),
    ).toBe(false)
    home.drones = 'sleeping'
    expect(observation(state, home.id, 'system', 'overview').rows).toContainEqual({
      label: '드론',
      value: '휴면',
    })
    home.drones = 'awake'
    expect(observation(state, home.id, 'system', 'overview').rows).toContainEqual({
      label: '드론',
      value: '활성',
    })
    home.buildings = []
    expect(observation(state, home.id, 'system', 'facilities').rows).toEqual([])
    home.deposits.food = 0
    expect(observation(state, home.id, 'system', 'resources').rows).toContainEqual({
      label: '식량원',
      value: '0',
    })
  })
  it('should show ship capability readings only for installed hardware and retain depleted shields', () => {
    const state = copyGame(createGame({cause: 'flare', seed: 731}))
    expect(observation(state, '', 'ship', 'overview').rows).toEqual([])
    state.mothership = {kind: 'ready'}
    const absent = observation(state, '', 'ship', 'overview').rows
    expect(
      absent.some((row) =>
        ['보호막', '에너지 비축 한도', '분석 거리', '분석 정밀도'].includes(row.label),
      ),
    ).toBe(false)
    state.modules.shield = 1
    state.modules.battery = 1
    state.modules.observatory = 1
    state.shields = 0
    const installed = observation(state, '', 'ship', 'overview').rows
    expect(installed).toContainEqual({label: '보호막', value: '0'})
    expect(installed.some((row) => row.label === '에너지 비축 한도')).toBe(true)
    expect(installed.some((row) => row.label === '분석 거리')).toBe(true)
  })
  it('should show assigned personnel only for a locally surveyed facility', () => {
    const state = copyGame(createGame({cause: 'flare', seed: 731}))
    const home = state.planets[0]
    const farm = home.buildings.find((entry) => entry.kind === 'farm')!
    farm.staff = 4
    const reading = observation(state, home.id, 'system', 'facilities').rows.find((row) =>
      row.href?.includes(encodeURIComponent(farm.id)),
    )!
    expect(reading.detail).toBe('배치된 작업자 4 / 10')
    home.surveyed = false
    const remote = observation(state, home.id, 'system', 'facilities').rows.find((row) =>
      row.href?.includes('farm'),
    )!
    expect(remote.detail).toBeUndefined()
    expect(remote.value).toBe('관측됨')
  })
  it('should reveal resource quantities only for surveyed planets even at maximum remote precision', () => {
    const state = copyGame(createGame({cause: 'flare', seed: 731}))
    state.stars.push({
      ...state.stars[0],
      companions: [],
      diskMass: 6000,
      luminosity: 1,
      mass: 1,
      snowLine: 2.7,
      system: 's-1',
    })
    discoverSystem(state, 's-1', 1)
    expect(observation(state, 's-1', 'galaxy', 'resources').groups).toEqual([])
    discoverSystem(state, 's-1', 2)
    const planets = state.planets.filter((planet) => planet.system === 's-1')
    expect(observation(state, 's-1', 'galaxy', 'resources').groups).toEqual([])
    discoverSystem(state, 's-1', 3)
    const partial = observation(state, 's-1', 'galaxy', 'resources').groups!
    expect(partial).toEqual([])
    const surveyed = state.planets.find((planet) => planet.id === planets[0].id)!
    surveyed.surveyed = true
    const full = observation(state, 's-1', 'galaxy', 'resources').groups!
    expect(full[0].rows).toContainEqual({
      label: '금속 광물',
      value: String(Math.floor(surveyed.deposits.metal)),
    })
    expect(full).toHaveLength(1)
    surveyed.observed = 0.01
    expect(observation(state, planets[1].id, 'system', 'resources').rows).toEqual([])
    const expected = Math.round(planets[1].habitat * 100)
    expect(observation(state, planets[1].id, 'system', 'overview').rows).toContainEqual({
      label: '거주 적합도',
      value: `${expected}%`,
    })
  })
  it('should conceal installed facilities until analysis and keep remote operation details private', () => {
    const state = copyGame(createGame({cause: 'flare', seed: 731}))
    state.stars.push({
      ...state.stars[0],
      companions: [],
      diskMass: 6000,
      luminosity: 1,
      mass: 1,
      snowLine: 2.7,
      system: 's-1',
    })
    discoverSystem(state, 's-1', 2)
    const planet = state.planets.find((entry) => entry.system === 's-1')!
    planet.buildings.push({
      enabled: false,
      id: 'remote-farm',
      kind: 'farm',
      level: 4,
      staff: 0,
    })
    expect(observation(state, 's-1', 'galaxy', 'facilities').groups).toEqual([])
    discoverSystem(state, 's-1', 3)
    const remote = observation(state, 's-1', 'galaxy', 'facilities').groups![0].rows
    expect(observation(state, 's-1', 'galaxy', 'facilities').groups).toHaveLength(1)
    expect(remote).toHaveLength(1)
    expect(remote[0].value).toBe('관측됨')
    expect(remote[0].href).not.toContain('remote-farm')
    planet.surveyed = true
    expect(observation(state, 's-1', 'galaxy', 'facilities').groups![0].rows[0].value).toContain(
      'Lv4',
    )
  })
  it('should report unanalysed coordinates without exposing a planet count or materializing any details', () => {
    const state = createGame({cause: 'flare', seed: 731})
    const before = structuredClone(state)
    const reading = observation(state, 's-1', 'galaxy', 'overview')
    expect(reading.title).toBe(galaxyCatalog(state).byId.get('s-1')!.name)
    expect(reading.rows).toContainEqual({label: '상태', value: '미분석'})
    const route = routeBetween(state, state.origin.system, 's-1')!
    expect(reading.rows).toContainEqual({
      label: '예상 항해',
      value: '0일',
    })
    expect(reading.rows).toContainEqual({label: '워프 경로', value: `미확보 · 0/${route.required}`})
    const displayed = reading.rows.find((row) => row.label === '워프 거리')!.value
    const [distance, maximum] = displayed.split(' / ').map(Number.parseFloat)
    expect(distance).toBeCloseTo(warpReach(state, 's-1').distance, 1)
    expect(maximum).toBe(warpReach(state, 's-1').maximum)
    expect(reading.rows.some((row) => row.label === '관측 행성')).toBe(false)
    expect(state).toEqual(before)
  })
  it('should conceal planetary environment and resources until the required analysis precision is reached', () => {
    const state = copyGame(createGame({cause: 'flare', seed: 731}))
    state.stars.push({
      ...state.stars[0],
      companions: [],
      diskMass: 6000,
      luminosity: 1,
      mass: 1,
      snowLine: 2.7,
      system: 's-1',
    })
    discoverSystem(state, 's-1', 1)
    expect(observation(state, 's-1', 'galaxy', 'overview').rows).toContainEqual({
      label: '관측 행성',
      value: '미확인',
    })
    discoverSystem(state, 's-1', 2)
    const planet = state.planets.find((entry) => entry.system === 's-1')!
    const overview = observation(state, planet.id, 'system', 'overview')
    expect(overview.rows.some((row) => row.label === '거주 적합도')).toBe(false)
    expect(observation(state, planet.id, 'system', 'resources').rows).toEqual([])
    discoverSystem(state, 's-1', 3)
    expect(
      observation(state, planet.id, 'system', 'overview').rows.some(
        (row) => row.label === '거주 적합도',
      ),
    ).toBe(true)
    expect(observation(state, planet.id, 'system', 'resources').rows).toEqual([])
  })
})

describe('deployed craft observation', () => {
  it('should show the selected ship overview and its own cargo without leaking planetary resources', () => {
    const initial = deployedGame()
    const state = {
      ...initial,
      crafts: initial.crafts.map((craft) => ({
        ...craft,
        energy: 12,
        hold: {...craft.hold, metal: 7},
      })),
    }
    expect(observation(state, 'scout-1', 'system', 'overview')).toMatchObject({
      rows: expect.arrayContaining([
        {label: '상태', value: '임무 수행'},
        {label: '에너지', value: '12'},
      ]),
      title: '탐사선 01',
    })
    expect(observation(state, 'scout-1', 'system', 'resources').rows).toEqual([
      {label: '금속', value: '7'},
    ])
    expect(observation(state, 'scout-1', 'system', 'facilities').rows).toEqual([])
  })
})
