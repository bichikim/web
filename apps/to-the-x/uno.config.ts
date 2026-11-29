import {defineConfig, presetWind3} from 'unocss'
import {
  colorChannels,
  colorProperty,
  DEFAULT_PALETTE,
  THEME_TOKENS,
  type ThemeToken,
} from './src/theme/colors'

const color = (token: ThemeToken) => `rgb(var(${colorProperty(token)}))`
const themeColors = Object.fromEntries(THEME_TOKENS.map((token) => [token, color(token)]))
const themeDefaults = THEME_TOKENS.map(
  (token) => `${colorProperty(token)}:${colorChannels(DEFAULT_PALETTE[token])}`,
).join(';')

export default defineConfig({
  preflights: [
    {
      getCSS: () =>
        [
          '*{box-sizing:border-box;border-style:solid;border-width:0}',
          `:root{${themeDefaults}}`,
          `html,body,#root{margin:0;min-height:100%;background:${color('ink')};color:${color('paper')}}`,
          'body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}',
          'button,input,select{font:inherit}button:disabled{cursor:not-allowed}',
          `::selection{background:${color('signal')};color:${color('ink')}}`,
        ].join(''),
    },
  ],
  presets: [presetWind3()],
  shortcuts: {
    's-action': [
      's-button bg-signal text-ink border-signal hover:bg-paper hover:border-paper ',
      'font-semibold',
    ].join(''),
    's-button': [
      'inline-flex items-center justify-center gap-2 min-h-10 px-3 py-2 border ',
      'border-line rounded-sm bg-transparent text-paper text-sm cursor-pointer ',
      'transition-colors hover:bg-panel hover:border-signal focus-visible:outline-2 ',
      'focus-visible:outline-signal focus-visible:outline-offset-3 disabled:opacity-35 ',
      'disabled:cursor-not-allowed',
    ].join(''),
    's-choice': [
      's-button border-transparent text-muted aria-pressed:text-signal ',
      'aria-pressed:border-signal aria-pressed:bg-panel',
    ].join(''),
    's-command-block':
      'inline-flex max-w-full min-h-7 items-center border border-line bg-panel text-signal',
    's-command-input':
      'min-h-8 min-w-20 flex-1 border-b border-line bg-transparent px-1 text-paper outline-none focus:border-signal',
    's-command-popup': [
      'absolute bottom-full left-0 m-0 mb-1 w-full list-none ',
      'border border-line bg-ink p-1',
    ].join(''),
    's-dialog': [
      'm-auto w-110 max-w-[calc(100vw-1rem)] max-h-[calc(100dvh-1rem)] ',
      'overflow-hidden border border-line bg-ink p-3 text-paper backdrop:bg-black/60',
    ].join(''),
    's-label': 'text-xs tracking-widest uppercase text-muted font-mono',
    's-mermaid': [
      '[&_svg]:max-w-full [&_svg]:h-auto [&_text]:fill-paper! ',
      '[&_.node_rect]:fill-panel! [&_.node_rect]:stroke-line! ',
      '[&_.node_polygon]:fill-panel! [&_.node_polygon]:stroke-line! ',
      '[&_.cluster>rect]:fill-deep! [&_.cluster>rect]:stroke-muted! ',
      '[&_.flowchart-link]:stroke-signal! [&_marker>*]:fill-signal! [&_marker>*]:stroke-signal! ',
      '[&_.edgeLabel_rect]:fill-ink! [&_a]:cursor-pointer ',
      '[&_a_.node_rect]:stroke-signal! [&_a:focus-visible]:outline-2 ',
      '[&_a:focus-visible]:outline-signal [&_a:hover_.node_rect]:stroke-paper!',
    ].join(''),
    's-nav-action': 's-choice min-h-8 whitespace-nowrap px-1 py-1 text-xs no-underline sm:px-2',
    's-select': [
      'bg-ink text-paper border border-line rounded-sm min-h-10 px-3 py-2 text-sm ',
      'focus:outline-signal max-w-full',
    ].join(''),
    's-stat': 'font-mono text-paper tabular-nums',
  },
  theme: {
    colors: themeColors,
    fontFamily: {
      mono: '"SFMono-Regular", Consolas, monospace',
      sans: [
        '"SF Pro Text", "Pretendard", -apple-system, BlinkMacSystemFont, "Segoe UI", ',
        'sans-serif',
      ].join(''),
    },
  },
})
