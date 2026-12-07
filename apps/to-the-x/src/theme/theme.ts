import {createSignal} from 'solid-js'
import {
  colorChannels,
  colorProperty,
  DEFAULT_PALETTE,
  THEME_TOKENS,
  type ThemePalette,
  type ThemeToken,
} from './colors'

const STORAGE_KEY = 'to-the-x:theme:v1'
const HEX_COLOR = /^#[0-9a-f]{6}$/iu
type ThemeOverrides = Partial<Record<ThemeToken, string>>
const [themeOverrides, setOverrides] = createSignal<ThemeOverrides>({})
export {themeOverrides}

export const themePalette = (): ThemePalette => ({...DEFAULT_PALETTE, ...themeOverrides()})

export const themeColor = (token: ThemeToken): string =>
  themeOverrides()[token] ?? DEFAULT_PALETTE[token]

export const themeColorNumber = (token: ThemeToken): number =>
  Number.parseInt(themeColor(token).slice(1), 16)

const applyColor = (token: ThemeToken, hex: string): void => {
  document.documentElement.style.setProperty(colorProperty(token), colorChannels(hex))
}

const storeColors = (colors: ThemeOverrides): void => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(colors))
  } catch {
    // Keep the current theme applied for this session.
  }
}

export const setThemePalette = (colors: ThemePalette): void => {
  for (const token of THEME_TOKENS) {
    applyColor(token, colors[token])
  }
  storeColors(setOverrides(colors))
}

export const restoreTheme = (): void => {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    const parsed: unknown = saved === null ? null : JSON.parse(saved)
    if (parsed === null || typeof parsed !== 'object') {
      return
    }
    const colors: ThemeOverrides = {}
    for (const token of THEME_TOKENS) {
      const hex: unknown = Reflect.get(parsed, token)
      if (typeof hex === 'string' && HEX_COLOR.test(hex)) {
        colors[token] = hex.toLowerCase()
        applyColor(token, colors[token])
      }
    }
    setOverrides(colors)
  } catch {
    // The default palette is available when browser storage is unavailable.
  }
}

export const setThemeColor = (token: ThemeToken, value: string): void => {
  if (!HEX_COLOR.test(value)) {
    return
  }
  const hex = value.toLowerCase()
  let changed = false
  const colors = setOverrides((previous) => {
    if ((previous[token] ?? DEFAULT_PALETTE[token]) === hex) {
      return previous
    }
    changed = true
    return {...previous, [token]: hex}
  })
  if (changed) {
    applyColor(token, hex)
    storeColors(colors)
  }
}
