import {randomWorldSeed} from '../game/generation/random-world-seed'
import {createSignal, For} from 'solid-js'
const MAX_SEED = 4294967295
const START_CAUSES = ['collapse', 'flare'] as const
import {CAUSES} from '../game/catalog'
import type {JourneyStart} from '../game/journey-contract'
import {DEFAULT_JOURNEY_DAY, type JourneyDayMinutes} from '../game/journey-time'
import {SSelect} from './SSelect'
import {SDevelopmentSpeed} from './SDevelopmentSpeed'
import {SJourneyPace} from './SJourneyPace'
import {START_SYSTEM_OPTIONS} from './start-system-options'
import {
  GALAXY_KINDS,
  GALAXY_SHAPES,
  type Cause,
  type GalaxyChoice,
  type StartSystemChoice,
} from '../game/types'
export interface SBriefingProps {
  readonly onStart: (options: JourneyStart) => void
}
const galaxyOptions = [
  {label: '랜덤', value: 'random' as const},
  ...GALAXY_KINDS.map((value) => ({label: GALAXY_SHAPES[value], value})),
]

export const SBriefing = (props: SBriefingProps) => {
  const [galaxy, setGalaxy] = createSignal<GalaxyChoice>('random')
  const [cause, setCause] = createSignal<Cause>('flare')
  const [startSystem, setStartSystem] = createSignal<StartSystemChoice>('random')
  const [developmentSpeed, setDevelopmentSpeed] = createSignal(false)
  const [dayMinutes, setDayMinutes] = createSignal<JourneyDayMinutes>(DEFAULT_JOURNEY_DAY)
  const [seed, setSeed] = createSignal(randomWorldSeed())
  const handleSeed = (event: InputEvent & {currentTarget: HTMLInputElement}) => {
    const value = event.currentTarget.valueAsNumber
    if (Number.isInteger(value) && value >= 0 && value <= MAX_SEED) {
      setSeed(value)
    }
  }
  const handleStart = () =>
    props.onStart({
      cause: cause(),
      dayMinutes: dayMinutes(),
      developmentSpeed: developmentSpeed(),
      galaxy: galaxy(),
      seed: seed(),
      startSystem: startSystem(),
    })
  return (
    <main class="mx-auto flex min-h-screen max-w-6xl flex-col justify-center px-6 py-12 md:px-12">
      <div class="mb-10 flex items-center gap-4">
        <span class="h-px w-10 bg-signal" />
        <span class="s-label text-signal">EXODUS / 항해 계획 001</span>
      </div>
      <div class="grid items-center gap-10 md:grid-cols-[1.2fr_1fr]">
        <div>
          <p class="s-label mb-5">지속 가능한 생존을 향해</p>
          <h1 class="m-0 text-6xl font-light tracking-tight md:text-8xl">
            TO THE <span class="text-signal">X</span>
          </h1>
          <p class="my-6 max-w-md text-lg leading-relaxed text-muted">
            멸망하는 고향을 떠나,
            <br />
            별들 사이에서 삶을 이어가는 여정.
          </p>
          <p class="max-w-md text-sm leading-relaxed text-muted">
            모함을 준비하고 성도를 관측한다. 함선을 보내 자원을 모으고, 머물 곳을 결정한다. 유망한
            행성 B는 하나의 가능성일 뿐이다.
          </p>
        </div>
        <div
          class={[
            'relative mx-auto flex h-64 w-64 items-center justify-center rounded-full border ',
            'border-line md:h-80 md:w-80',
          ].join('')}
          aria-hidden="true"
        >
          <div class="absolute inset-7 rounded-full border border-signal/50" />
          <div class="absolute inset-20 rounded-full border border-signal/30" />
          <div class="h-32 w-15 rounded-full border-2 border-signal bg-ink" />
          <span class="absolute bottom-8 font-mono text-xs tracking-widest text-muted">
            ROTATIONAL HABITAT
          </span>
        </div>
      </div>
      <fieldset class="m-0 mt-12 border-0 p-0">
        <legend class="s-label mb-4">고향의 마지막 날</legend>
        <div class="grid gap-3 md:grid-cols-2">
          <For each={START_CAUSES}>
            {(id) => (
              <label
                class={[
                  'cursor-pointer border border-line p-5 has-[:checked]:border-signal ',
                  'has-[:checked]:bg-panel hover:border-muted',
                ].join('')}
              >
                <span class="flex items-center gap-3 text-paper">
                  <input
                    type="radio"
                    name="cause"
                    value={id}
                    checked={cause() === id}
                    onChange={() => setCause(id)}
                  />
                  {CAUSES[id].name}
                </span>
                <span class="mt-3 block text-sm leading-relaxed text-muted">
                  {CAUSES[id].description}
                </span>
              </label>
            )}
          </For>
        </div>
      </fieldset>
      <fieldset class="m-0 mt-7 border-0 p-0">
        <legend class="s-label mb-3">시작 행성</legend>
        <label class="flex w-fit flex-wrap items-center gap-2 text-xs text-muted">
          항성계 구성
          <SSelect
            aria-label="항성계 구성"
            containerClass="min-w-40"
            class="min-h-9 text-xs"
            options={START_SYSTEM_OPTIONS.map((entry) => ({label: entry.name, value: entry.value}))}
            value={startSystem()}
            onChange={setStartSystem}
          />
        </label>
      </fieldset>
      <div class="mt-7 flex flex-wrap items-center gap-6">
        <label class="flex items-center gap-2 text-xs text-muted">
          은하 형태
          <SSelect
            aria-label="은하 형태"
            containerClass="min-w-40"
            class="min-h-9 text-xs"
            options={galaxyOptions}
            value={galaxy()}
            onChange={setGalaxy}
          />
        </label>
        <label class="flex items-center gap-2 text-xs text-muted">
          세계 시드
          <input
            class="w-32 border border-line bg-ink px-2 py-2 font-mono text-paper"
            type="number"
            min="0"
            max="4294967295"
            step="1"
            value={seed()}
            onInput={handleSeed}
          />
        </label>
        <button class="s-button" onClick={() => setSeed(randomWorldSeed())}>
          무작위
        </button>
        <SJourneyPace value={dayMinutes()} onChange={setDayMinutes} />
        <SDevelopmentSpeed
          checked={developmentSpeed()}
          onChange={(enabled) => {
            setDevelopmentSpeed(enabled)
          }}
        />
        <button class="s-action min-w-44" onClick={handleStart}>
          여정 시작 <span aria-hidden="true">→</span>
        </button>
        <a class="s-button" href="#/encyclopedia">
          백과사전
        </a>
        <a class="s-button" href="#/experiments">
          실험
        </a>
        <p class="m-0 text-xs text-muted">싱글 · 자동 저장 · 선택형 텍스트 명령</p>
      </div>
    </main>
  )
}
