import {invoke, isTauri} from '@tauri-apps/api/core'
import {createMemo, createSignal, onCleanup} from 'solid-js'

const FRAME_RATE_OPTIONS = [
  {label: '30 FPS', value: '30'},
  {label: '60 FPS', value: '60'},
  {label: '120 FPS', value: '120'},
] as const

type FrameRate = (typeof FRAME_RATE_OPTIONS)[number]['value']

const DEFAULT_RATE: FrameRate = '60'
const STORAGE_KEY = 'poffo-companion:animation-frame-rate'

const readFrameRate = () => {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    return FRAME_RATE_OPTIONS.find((option) => option.value === saved)?.value ?? DEFAULT_RATE
  } catch {
    return DEFAULT_RATE
  }
}

const useDisplayRefreshRate = () => {
  const [maximum, setMaximum] = createSignal(Number(DEFAULT_RATE))
  const controller = new AbortController()
  let revision = 0
  const refresh = () => {
    if (!isTauri()) {
      return
    }
    revision += 1
    const request = revision
    invoke<number | null>('companion_display_refresh_rate')
      .catch((cause: unknown) => {
        console.warn('Could not read the Companion display refresh rate', cause)
        return null
      })
      .then((rate) => {
        if (!controller.signal.aborted && request === revision) {
          setMaximum(rate ?? Number(DEFAULT_RATE))
        }
      })
  }
  if (isTauri()) {
    const {signal} = controller
    window.addEventListener('focus', refresh, {signal})
    window.addEventListener('resize', refresh, {signal})
    onCleanup(() => controller.abort())
    refresh()
  }
  return {maximum, refresh}
}

export const useFrameRateSetting = () => {
  const display = useDisplayRefreshRate()
  const [preferred, setPreferred] = createSignal<FrameRate>(readFrameRate())
  const options = createMemo(() => {
    const maximum = Math.max(Number(FRAME_RATE_OPTIONS[0].value), display.maximum())
    return FRAME_RATE_OPTIONS.filter(({value}) => Number(value) <= maximum)
  })
  const value = createMemo(() => {
    const available = options()
    return (
      available.find((option) => option.value === preferred())?.value ??
      available.at(-1)?.value ??
      DEFAULT_RATE
    )
  })
  const select = (rate: FrameRate) => {
    if (options().some(({value}) => value === rate)) {
      localStorage.setItem(STORAGE_KEY, rate)
      setPreferred(rate)
    }
  }
  return {options, refresh: display.refresh, select, value}
}
