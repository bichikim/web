import {colorSchemePreflight} from '@winter-love/puppet/uno/poffo-theme'

const light = {
  action: '#d1eaf9',
  'action-hover': '#bde1f7',
  composer: 'rgb(230 247 255 / 68%)',
  'composer-border': '#6e9dbb',
  'composer-focus': '#0059b8',
  placeholder: '#233a54',
  reply: 'rgb(236 248 255 / 66%)',
  'reply-border': '#89b6d1',
  sent: 'rgb(183 224 255 / 70%)',
  'sent-border': '#5e9bc8',
} as const

const dark = {
  action: '#263f5a',
  'action-hover': '#345475',
  composer: 'rgb(18 39 63 / 72%)',
  'composer-border': '#6183a4',
  'composer-focus': '#83caff',
  placeholder: '#dcecff',
  reply: 'rgb(25 48 73 / 70%)',
  'reply-border': '#4a6d8c',
  sent: 'rgb(17 49 84 / 72%)',
  'sent-border': '#5c93c5',
} satisfies Record<keyof typeof light, string>

const scheme = {nativeSchemeAttribute: 'data-companion-theme', scope: ':root'}

export const conversationColorPreflight = colorSchemePreflight({
  ...scheme,
  dark,
  light,
  namespace: 'companion-chat',
})

export const stageColorPreflight = colorSchemePreflight({
  ...scheme,
  dark: {
    background: '12 26 48',
    dialog: 'rgb(16 34 56 / 82%)',
    'dialog-scrim': 'rgb(0 7 18 / 42%)',
    focus: '#83caff',
    glow: '44 109 160',
    'glow-opacity': '.64',
    icon: 'rgb(26 47 73 / 75%)',
    'icon-active': 'rgb(115 188 255 / 84%)',
    'icon-hover': 'rgb(41 76 110 / 86%)',
    text: '#ecf6ff',
  },
  light: {
    background: '228 241 247',
    dialog: 'rgb(251 254 255 / 81%)',
    'dialog-scrim': 'rgb(17 44 71 / 24%)',
    focus: '#0059b8',
    glow: '252 255 255',
    'glow-opacity': '.85',
    icon: 'rgb(239 251 255 / 74%)',
    'icon-active': 'rgb(0 100 207 / 86%)',
    'icon-hover': 'rgb(255 255 255 / 84%)',
    text: '#112c47',
  },
  namespace: 'companion-stage',
})

const uiLight = {
  accent: '#0056ad',
  border: '#6689a5',
  canvas: '#e4f2fb',
  danger: '#982d30',
  'danger-surface': '#fceae8',
  disabled: '#e3edf5',
  'disabled-text': '#48637b',
  field: '#fbfdff',
  focus: '#0059b8',
  hover: '#e3f1fb',
  line: '#c4d9e9',
  muted: '#405a73',
  'on-primary': '#ffffff',
  'on-primary-action': '#ffffff',
  panel: '#f4faff',
  pressed: '#cae5fb',
  primary: '#0064cf',
  'primary-action': '#0064cf',
  'primary-action-hover': '#0054ad',
  'primary-hover': '#0054ad',
  selected: '#d3ebff',
  soft: '#e7f2fa',
  text: '#112c47',
} as const

const uiDark = {
  accent: '#91ccff',
  border: '#6587a7',
  canvas: '#0c1a30',
  danger: '#ffb0aa',
  'danger-surface': '#442824',
  disabled: '#23354b',
  'disabled-text': '#acc0d4',
  field: '#152940',
  focus: '#83caff',
  hover: '#1e3854',
  line: '#344e68',
  muted: '#b4c8de',
  'on-primary': '#091d32',
  'on-primary-action': '#ffffff',
  panel: '#102238',
  pressed: '#305373',
  primary: '#73bcff',
  'primary-action': '#1468bd',
  'primary-action-hover': '#0f58a2',
  'primary-hover': '#9ad0ff',
  selected: '#24466a',
  soft: '#192f49',
  text: '#edf6ff',
} satisfies Record<keyof typeof uiLight, string>

export const companionUiPreflight = colorSchemePreflight({
  ...scheme,
  dark: uiDark,
  light: uiLight,
  namespace: 'poffo-ui',
})

export const companionColors = {
  chat: {
    action: 'var(--companion-chat-action)',
    'action-hover': 'var(--companion-chat-action-hover)',
    placeholder: 'var(--companion-chat-placeholder)',
  },
  stage: {
    focus: 'var(--companion-stage-focus)',
    text: 'var(--companion-stage-text)',
  },
  ui: Object.fromEntries(Object.keys(uiLight).map((role) => [role, `var(--poffo-ui-${role})`])),
}
