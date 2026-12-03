/** Shared color tokens for UnoCSS and canvas rendering. */
const PALETTE = [
  ['ink', '#000000'],
  ['deep', '#0b0b0b'],
  ['panel', '#141414'],
  ['line', '#29474d'],
  ['muted', '#a1bab9'],
  ['paper', '#e8e5d7'],
  ['signal', '#94d7c6'],
  ['amber', '#e5b879'],
  ['error', '#ef6b73'],
  ['danger', '#f1a796'],
  ['hull-bore', '#647c82'],
  ['hull-drive', '#43575d'],
  ['hull-face', '#99aaad'],
  ['hull-joint', '#42575e'],
  ['hull-stripe', '#e5c79b'],
  ['hull-wall', '#52666c'],
  ['hull-wallLight', '#819499'],
  ['hull-wallShadow', '#29383e'],
] as const

export type ThemeToken = (typeof PALETTE)[number][0]
export type ThemePalette = Readonly<Record<ThemeToken, string>>

export const DEFAULT_PALETTE = Object.fromEntries(PALETTE) as ThemePalette

export const THEME_TOKENS: readonly ThemeToken[] = PALETTE.map(([token]) => token)

export const colorProperty = (token: ThemeToken) => `--ttx-${token}`

export const colorChannels = (hex: string) =>
  (hex.slice(1).match(/[0-9a-f]{2}/giu) ?? [])
    .map((channel) => Number.parseInt(channel, 16))
    .join(' ')
