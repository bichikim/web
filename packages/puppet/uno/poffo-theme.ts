import {colorDefaults} from './colors'

const light = {
  accent: '#205e49',
  border: '#778980',
  canvas: '#eff4f1',
  danger: '#982d30',
  'danger-surface': '#fceae8',
  disabled: '#e7eeea',
  'disabled-text': '#52675d',
  field: '#ffffff',
  focus: '#21674f',
  hover: '#e1ebe5',
  line: '#cbd9d1',
  muted: '#475d53',
  'on-primary': '#ffffff',
  panel: '#f8faf9',
  pressed: '#d5e5dc',
  primary: '#225946',
  'primary-hover': '#174737',
  selected: '#d9ede3',
  soft: '#eaf0ed',
  text: '#192821',
} as const

const dark = {
  accent: colorDefaults.accent,
  border: '#70867c',
  canvas: colorDefaults.panel,
  danger: '#ffb0aa',
  'danger-surface': '#442824',
  disabled: '#2a3530',
  'disabled-text': '#a3b5ad',
  field: '#212d27',
  focus: '#82dfb9',
  hover: '#2a3e35',
  line: '#3a4d43',
  muted: colorDefaults['text-secondary'],
  'on-primary': colorDefaults['on-accent'],
  panel: '#19221e',
  pressed: '#314c3f',
  primary: '#90dcc0',
  'primary-hover': '#afe9d3',
  selected: '#234639',
  soft: '#24322b',
  text: colorDefaults.text,
} satisfies Record<keyof typeof light, string>

export const poffoColors = {
  ui: Object.fromEntries(Object.keys(light).map((role) => [role, `var(--poffo-ui-${role})`])),
}

interface ColorSchemeOptions {
  readonly scope: string
  readonly namespace: string
  readonly light: Record<string, string>
  readonly dark: Record<string, string>
  readonly nativeSchemeAttribute?: string
}

export const colorSchemePreflight = ({
  scope,
  namespace,
  light,
  dark,
  nativeSchemeAttribute,
}: ColorSchemeOptions) => {
  const declarations = (palette: Record<string, string>) =>
    Object.entries(palette)
      .map(([role, color]) => `--${namespace}-${role}:${color};`)
      .join('')
  const systemScope =
    nativeSchemeAttribute === undefined ? scope : `${scope}:not([${nativeSchemeAttribute}])`
  const nativeDarkScope = `${scope}[${nativeSchemeAttribute}="dark"]`
  const darkDeclarations = `color-scheme:dark;${declarations(dark)}`
  return () =>
    `${scope}{color-scheme:light;${declarations(light)}}` +
    `@media(prefers-color-scheme:dark){${systemScope}{${darkDeclarations}}}${
      nativeSchemeAttribute === undefined ? '' : `${nativeDarkScope}{${darkDeclarations}}`
    }`
}

export const poffoColorPreflight = (scope: string, nativeSchemeAttribute?: string) =>
  colorSchemePreflight({dark, light, namespace: 'poffo-ui', nativeSchemeAttribute, scope})
