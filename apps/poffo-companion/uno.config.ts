import {defineConfig, presetWind3} from 'unocss'
import {
  companionColors,
  companionUiPreflight,
  conversationColorPreflight,
  stageColorPreflight,
} from './uno/colors'

export default defineConfig({
  preflights: [
    {getCSS: companionUiPreflight},
    {getCSS: conversationColorPreflight},
    {getCSS: stageColorPreflight},
  ],
  presets: [presetWind3()],
  rules: [
    [
      'companion-chat-outline',
      {
        'box-shadow': '0 0 0 var(--chat-outline-width, 0.75px) var(--chat-ink)',
      },
    ],
    ['companion-conversation-tools-anchor', {'anchor-name': '--companion-conversation-tools'}],
    ['companion-voice-joiner', {content: '"\\2060"'}],
  ],
  shortcuts: {
    'companion-backdrop-glass': [
      '[background-color:var(--glass-paper)] [backdrop-filter:blur(var(--companion-backdrop-blur))]',
      '[[data-native-stage=android]_&]:[backdrop-filter:none]',
    ],
    'companion-button': 'companion-button-base bg-transparent text-inherit',
    'companion-button-base': [
      'inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-solid',
      'border-transparent px-4 py-2 font-semibold text-sm',
      '[font-family:inherit] focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-ui-focus',
      '[&:disabled:not([aria-busy=true])]:opacity-50',
    ].join(' '),
    'companion-button-content': 'grid grid-cols-[1rem_minmax(0,auto)_1rem] items-center gap-x-2',
    'companion-button-primary': 'companion-button-base companion-primary-action border-0',
    'companion-button-secondary': 'companion-button border-ui-border enabled:hover:bg-ui-hover',
    'companion-chat-bubble': [
      'companion-chat-outline companion-backdrop-glass pointer-events-auto relative min-w-0',
      'px-3.5 py-2 text-sm leading-5.5 text-ui-text',
    ],
    'companion-chat-reply': [
      'companion-chat-bubble max-w-[86%] self-start rounded-[17px_17px_17px_2px]',
      '[--glass-paper:var(--companion-chat-reply)] [--chat-ink:var(--companion-chat-reply-border)]',
    ],
    'companion-chat-sent': [
      'companion-chat-bubble max-w-[80%] self-end rounded-[17px_17px_2px_17px]',
      '[--glass-paper:var(--companion-chat-sent)] [--chat-ink:var(--companion-chat-sent-border)]',
    ],
    'companion-composer-button': [
      'grid h-8 w-8 shrink-0 cursor-pointer place-items-center rounded-full border-0 p-0',
      'focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-ui-focus',
    ],
    'companion-composer-shape': [
      'companion-chat-outline absolute bottom-3 left-1 right-2 top-1 rounded-[19px_19px_2px_19px]',
      '[--chat-outline-width:1px]',
    ],
    'companion-composer-stroke': 'pointer-events-none absolute -bottom-3 -left-1 -right-2 -top-1',
    'companion-composer-stroke-default':
      'companion-composer-stroke [--chat-ink:var(--companion-chat-composer-border)]',
    'companion-composer-stroke-focus': [
      'companion-composer-stroke hidden [--chat-ink:var(--companion-chat-composer-focus)] group-focus-within:block',
      'motion-safe:group-focus-within:animate-companion-outline',
    ],
    'companion-dialog-glass':
      'companion-backdrop-glass [--glass-paper:var(--companion-stage-dialog)]',
    'companion-field': [
      'box-border w-full min-h-11 rounded-xl border border-solid border-ui-border bg-ui-field',
      'px-3 py-2 text-base text-ui-text placeholder:text-ui-muted [font-family:inherit]',
      'focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-ui-focus',
    ].join(' '),
    'companion-primary-action':
      'bg-ui-primary-action text-ui-on-primary-action enabled:hover:bg-ui-primary-action-hover',
    'companion-spinner': 'block size-4 shrink-0 fill-none stroke-current stroke-2',
    'companion-spinner-ring':
      'origin-center [stroke-dasharray:32_20] motion-safe:animate-spin [stroke-linecap:round]',
    'companion-stage-button': [
      'companion-backdrop-glass grid h-11 w-11 place-items-center rounded-full border-0 p-0 text-inherit',
      '[--glass-paper:var(--companion-stage-icon)] aria-pressed:[--glass-paper:var(--companion-stage-icon-active)]',
      '[&:not([aria-pressed=true]):hover]:[--glass-paper:var(--companion-stage-icon-hover)]',
      'focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-stage-focus',
    ],
    'companion-ui-breadcrumb-arrow': [
      'companion-ui-breadcrumb-control w-6 shrink-0 border-transparent bg-transparent p-0 text-ui-muted',
      'hover:bg-ui-hover hover:text-ui-text',
    ],
    'companion-ui-breadcrumb-control': [
      'box-border inline-flex min-h-8 min-w-0 max-w-full cursor-pointer items-center justify-center gap-2',
      'rounded-md border border-solid text-left text-[13px] [font-family:inherit]',
      '[anchor-name:var(--companion-ui-anchor)] appearance-none',
      'focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-ui-focus',
      'aria-disabled:cursor-default aria-disabled:opacity-50',
    ],
    'companion-ui-breadcrumb-select': [
      'companion-ui-breadcrumb-control border-ui-border bg-ui-field px-2 py-1 font-medium text-ui-text',
      'hover:border-ui-accent hover:bg-ui-hover',
    ],
    'companion-ui-chain-action': [
      'h-6 w-6 cursor-pointer rounded border-0 bg-transparent text-ui-muted hover:bg-ui-hover',
      'focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-ui-focus',
      'disabled:opacity-30 disabled:cursor-default',
    ],
    'companion-ui-disclosure': [
      'flex min-h-10 box-border cursor-pointer list-none items-center gap-2 rounded-lg px-3 py-2',
      'border-0 border-b border-solid border-transparent text-[13px] font-medium leading-5 text-ui-text',
      'select-none hover:bg-ui-hover [&::-webkit-details-marker]:hidden',
      'focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-[-2px]',
      'focus-visible:outline-ui-focus',
      "after:content-[''] after:ml-auto after:block after:h-1.5 after:w-1.5 after:shrink-0",
      'after:border-0 after:border-b-2 after:border-r-2 after:border-solid after:border-ui-muted after:rotate-45',
    ],
    'companion-ui-disclosure-content': 'grid min-w-0 gap-3 p-3',
    'companion-ui-disclosure-panel': [
      'min-w-0 rounded-lg border border-solid border-ui-line bg-ui-panel',
      '[&[open]>summary]:rounded-b-none [&[open]>summary]:border-b-ui-line',
      '[&[open]>summary]:after:rotate-225',
    ],
    'companion-ui-field': [
      'box-border min-h-8 min-w-0 w-full rounded-md border border-solid border-ui-border bg-ui-field',
      'px-2 py-1 text-[13px] text-ui-text placeholder:text-ui-muted focus-visible:outline-2',
      'focus-visible:outline-solid',
      'focus-visible:outline-offset-2 focus-visible:outline-ui-focus disabled:opacity-50',
    ],
    'companion-ui-file-button': [
      'companion-ui-field w-auto shrink-0 cursor-pointer appearance-none [font-family:inherit]',
      'hover:bg-ui-hover aria-disabled:opacity-50 aria-disabled:cursor-default',
    ],
    'companion-ui-menu': [
      'fixed box-border m-0 p-1 border border-solid border-ui-border rounded-lg bg-ui-field text-ui-text',
      'shadow-lg text-[13px] [font-family:inherit] overflow-y-auto overscroll-contain',
      '[position-anchor:var(--companion-ui-anchor)] [left:anchor(left)] [top:calc(anchor(bottom)+6px)]',
      'right-auto bottom-auto [min-width:anchor-size(width)] [max-width:calc(100dvw-2rem)]',
      '[max-height:min(16rem,calc(100dvh-2rem))] [position-try-fallbacks:flip-block,flip-inline]',
    ],
    'companion-ui-number': [
      'box-border grid min-h-8 w-22 grid-cols-[minmax(0,1fr)_1.5rem] overflow-hidden',
      'rounded-md border border-solid border-ui-border bg-ui-field text-ui-text',
      'focus-within:outline-solid focus-within:outline-2 focus-within:outline-offset-2',
      'focus-within:outline-ui-focus aria-disabled:opacity-50',
    ],
    'companion-ui-number-text': [
      'box-border min-w-0 w-full appearance-none border-0 bg-transparent px-2 py-1 text-[13px]',
      '[font-family:inherit] text-ui-text focus:outline-none',
    ],
    'companion-ui-option': [
      'flex min-h-8 items-center justify-between gap-3 rounded px-2 py-1 cursor-pointer select-none',
      'hover:bg-ui-hover data-[active=true]:bg-ui-selected data-[active=true]:text-ui-accent',
    ],
    'companion-ui-section-tab': [
      'flex min-h-10 min-w-0 items-center justify-center gap-2 border-0 border-b-2 border-solid',
      'border-transparent px-2 text-[13px] text-ui-muted',
      'peer-checked:border-ui-accent peer-checked:text-ui-accent peer-checked:font-semibold',
      'peer-focus-visible:outline-solid peer-focus-visible:outline-2',
      'peer-focus-visible:outline-offset-[-2px] peer-focus-visible:outline-ui-focus peer-disabled:opacity-50',
    ],
    'companion-ui-segment': [
      'flex min-h-8 min-w-0 items-center justify-center gap-2 rounded-md px-3 text-[13px] text-ui-text',
      'peer-checked:bg-ui-selected peer-checked:text-ui-accent peer-checked:font-semibold',
      'peer-focus-visible:outline-solid',
      'peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ui-focus',
      'peer-disabled:opacity-50',
    ],
    'companion-ui-select': [
      'companion-ui-field flex items-center gap-3 text-left appearance-none [font-family:inherit]',
      '[anchor-name:var(--companion-ui-anchor)] cursor-pointer hover:border-ui-accent',
      'aria-disabled:cursor-default aria-disabled:opacity-50',
    ],
    'companion-ui-settings-link': [
      'flex min-h-10 min-w-0 flex-1 cursor-pointer items-center justify-between gap-3',
      'rounded-md border-0 bg-transparent px-3 py-2 text-left text-[13px] text-ui-text [font-family:inherit]',
      'hover:bg-ui-hover focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-ui-focus',
      'disabled:cursor-default disabled:opacity-40',
    ],
    'companion-ui-speech-action': [
      'relative ml-1.5 inline-flex size-6 cursor-pointer items-center justify-center appearance-none align-[-0.25em]',
      'rounded-full border-0 bg-chat-action p-0 leading-none transition-colors duration-150 hover:bg-chat-action-hover',
      'focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-ui-focus',
      'disabled:cursor-default disabled:opacity-50 motion-reduce:transition-none',
    ],
    'companion-ui-speech-icon': [
      'size-3.5 fill-none stroke-current [stroke-width:1.75]',
      '[stroke-linecap:round] [stroke-linejoin:round]',
    ],
    'companion-ui-step': [
      'grid place-items-center appearance-none border-0 bg-transparent p-0 text-ui-muted',
      'cursor-pointer hover:bg-ui-hover active:bg-ui-pressed disabled:opacity-40 disabled:cursor-default',
    ],
  },
  theme: {
    animation: {
      durations: {'companion-outline': '520ms'},
      keyframes: {
        'companion-outline': '{0% { clip-path: inset(0 100% 0 0); } 100% { clip-path: inset(0); }}',
      },
    },
    colors: companionColors,
  },
})
