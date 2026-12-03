import {DEFAULT_PALETTE, type ThemeToken} from './colors'

interface ThemePreset {
  readonly name: string
  readonly colors: Readonly<Record<ThemeToken, string>>
}

export const THEME_PRESETS: readonly ThemePreset[] = [
  {colors: DEFAULT_PALETTE, name: '오리지널'},
  {
    colors: {
      amber: '#edc383',
      danger: '#f4aaab',
      deep: '#0c1726',
      error: '#f98798',
      'hull-bore': '#7997ad',
      'hull-drive': '#344e67',
      'hull-face': '#a1b9cd',
      'hull-joint': '#3a5269',
      'hull-stripe': '#e5be80',
      'hull-wall': '#526f8a',
      'hull-wallLight': '#8fa7be',
      'hull-wallShadow': '#26374c',
      ink: '#060d16',
      line: '#55738f',
      muted: '#a6bbd0',
      panel: '#152339',
      paper: '#e9f1fa',
      signal: '#8ed0ff',
    },
    name: '심해',
  },
  {
    colors: {
      amber: '#f0bd90',
      danger: '#f6aeaa',
      deep: '#191421',
      error: '#f391a5',
      'hull-bore': '#88758b',
      'hull-drive': '#534361',
      'hull-face': '#b3a2bd',
      'hull-joint': '#514666',
      'hull-stripe': '#ebc39b',
      'hull-wall': '#725e80',
      'hull-wallLight': '#9b88ab',
      'hull-wallShadow': '#33283d',
      ink: '#100c15',
      line: '#796389',
      muted: '#c5b2ce',
      panel: '#241b2d',
      paper: '#f2eaf6',
      signal: '#d9adf1',
    },
    name: '황혼',
  },
  {
    colors: {
      amber: '#f6d590',
      danger: '#f2a19d',
      deep: '#1d1511',
      error: '#fa8991',
      'hull-bore': '#927e72',
      'hull-drive': '#5c473e',
      'hull-face': '#c1aa98',
      'hull-joint': '#62483f',
      'hull-stripe': '#f2c078',
      'hull-wall': '#7b6357',
      'hull-wallLight': '#ab9081',
      'hull-wallShadow': '#412f29',
      ink: '#120c09',
      line: '#8a6653',
      muted: '#cfb4a4',
      panel: '#2a1d17',
      paper: '#f8ede0',
      signal: '#ffad83',
    },
    name: '적색왜성',
  },
]
