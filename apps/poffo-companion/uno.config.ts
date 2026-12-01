import {defineConfig, presetWind3} from 'unocss'

export default defineConfig({
  presets: [presetWind3()],
  shortcuts: {
    'companion-button': [
      'inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-solid',
      'border-transparent bg-transparent px-4 py-2 font-semibold text-sm text-inherit',
      '[font-family:inherit] focus-visible:outline-2 focus-visible:outline-emerald-500 disabled:opacity-50',
    ].join(' '),
    'companion-field': [
      'box-border w-full min-h-11 rounded-xl border border-solid border-stone-300 bg-white',
      'px-3 py-2 text-base [font-family:inherit] focus-visible:outline-2 focus-visible:outline-emerald-600',
    ].join(' '),
    'companion-ui-breadcrumb-arrow': [
      'companion-ui-breadcrumb-control w-6 shrink-0 border-transparent bg-transparent p-0 text-stone-500',
      'hover:bg-stone-200 hover:text-stone-900',
    ],
    'companion-ui-breadcrumb-control': [
      'box-border inline-flex min-h-8 min-w-0 max-w-full cursor-pointer items-center justify-center gap-2',
      'rounded-md border border-solid text-left text-[13px] [font-family:inherit]',
      '[anchor-name:var(--companion-ui-anchor)] appearance-none',
      'focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-blue-700',
      'aria-disabled:cursor-default aria-disabled:opacity-50',
    ],
    'companion-ui-breadcrumb-select': [
      'companion-ui-breadcrumb-control border-stone-300 bg-white px-2 py-1 font-medium text-stone-900',
      'hover:border-stone-400 hover:bg-stone-50',
    ],
    'companion-ui-button': [
      'min-h-10 rounded-lg bg-stone-800 px-4 py-2 text-sm text-white hover:bg-stone-700',
      'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-700 disabled:opacity-50',
    ],
    'companion-ui-chain-action': [
      'h-6 w-6 cursor-pointer rounded border-0 bg-transparent text-stone-500 hover:bg-stone-100',
      'focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-blue-700',
      'disabled:opacity-30 disabled:cursor-default',
    ],
    'companion-ui-disclosure': [
      'flex min-h-10 box-border cursor-pointer list-none items-center gap-2 rounded-lg px-3 py-2',
      'border-0 border-b border-solid border-transparent text-[13px] font-medium leading-5 text-stone-700',
      'select-none hover:bg-stone-100/80 [&::-webkit-details-marker]:hidden',
      'focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-[-2px]',
      'focus-visible:outline-blue-700',
      "after:content-[''] after:ml-auto after:block after:h-1.5 after:w-1.5 after:shrink-0",
      'after:border-0 after:border-b-2 after:border-r-2 after:border-solid after:border-stone-500 after:rotate-45',
    ],
    'companion-ui-disclosure-content': 'grid min-w-0 gap-3 p-3',
    'companion-ui-disclosure-panel': [
      'min-w-0 rounded-lg border border-solid border-stone-200 bg-stone-50/60',
      '[&[open]>summary]:rounded-b-none [&[open]>summary]:border-b-stone-200',
      '[&[open]>summary]:after:rotate-225',
    ],
    'companion-ui-field': [
      'box-border min-h-8 min-w-0 w-full rounded-md border border-solid border-stone-300 bg-white',
      'px-2 py-1 text-[13px] text-stone-900 focus-visible:outline-2',
      'focus-visible:outline-solid',
      'focus-visible:outline-offset-2 focus-visible:outline-blue-700 disabled:opacity-50',
    ],
    'companion-ui-file-button': [
      'companion-ui-field w-auto shrink-0 cursor-pointer appearance-none [font-family:inherit]',
      'hover:bg-stone-50 aria-disabled:opacity-50 aria-disabled:cursor-default',
    ],
    'companion-ui-menu': [
      'fixed box-border m-0 p-1 border border-solid border-stone-300 rounded-lg bg-white text-stone-900',
      'shadow-lg text-[13px] [font-family:inherit] overflow-y-auto overscroll-contain',
      '[position-anchor:var(--companion-ui-anchor)] [left:anchor(left)] [top:calc(anchor(bottom)+6px)]',
      'right-auto bottom-auto [min-width:anchor-size(width)] [max-width:calc(100dvw-2rem)]',
      '[max-height:min(16rem,calc(100dvh-2rem))] [position-try-fallbacks:flip-block,flip-inline]',
    ],
    'companion-ui-number': [
      'box-border grid min-h-8 w-22 grid-cols-[minmax(0,1fr)_1.5rem] overflow-hidden',
      'rounded-md border border-solid border-stone-300 bg-white text-stone-900',
      'focus-within:outline-solid focus-within:outline-2 focus-within:outline-offset-2',
      'focus-within:outline-blue-700 aria-disabled:opacity-50',
    ],
    'companion-ui-number-text': [
      'box-border min-w-0 w-full appearance-none border-0 bg-transparent px-2 py-1 text-[13px]',
      '[font-family:inherit] text-stone-900 focus:outline-none',
    ],
    'companion-ui-option': [
      'flex min-h-8 items-center justify-between gap-3 rounded px-2 py-1 cursor-pointer select-none',
      'hover:bg-stone-100 data-[active=true]:bg-blue-50 data-[active=true]:text-blue-800',
    ],
    'companion-ui-section-tab': [
      'flex min-h-10 min-w-0 items-center justify-center gap-2 border-0 border-b-2 border-solid',
      'border-transparent px-2 text-[13px] text-stone-600',
      'peer-checked:border-blue-700 peer-checked:text-blue-700 peer-checked:font-semibold',
      'peer-focus-visible:outline-solid peer-focus-visible:outline-2',
      'peer-focus-visible:outline-offset-[-2px] peer-focus-visible:outline-blue-700 peer-disabled:opacity-50',
    ],
    'companion-ui-segment': [
      'flex min-h-8 min-w-0 items-center justify-center gap-2 rounded-md px-3 text-[13px] text-stone-700',
      'peer-checked:bg-white peer-checked:text-blue-700 peer-checked:shadow-sm',
      'peer-focus-visible:outline-solid',
      'peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-blue-700',
      'peer-disabled:opacity-50',
    ],
    'companion-ui-select': [
      'companion-ui-field flex items-center gap-3 text-left appearance-none [font-family:inherit]',
      '[anchor-name:var(--companion-ui-anchor)] cursor-pointer hover:border-stone-400',
      'aria-disabled:cursor-default aria-disabled:opacity-50',
    ],
    'companion-ui-settings-link': [
      'flex min-h-10 min-w-0 flex-1 cursor-pointer items-center justify-between gap-3',
      'rounded-md border-0 bg-transparent px-3 py-2 text-left text-[13px] text-stone-800 [font-family:inherit]',
      'hover:bg-stone-100 focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-blue-700',
      'disabled:cursor-default disabled:opacity-40',
    ],
    'companion-ui-speech-action': [
      'relative inline-flex h-6 min-w-6 shrink-0 cursor-pointer items-center justify-center appearance-none',
      'rounded-md border-0 bg-transparent p-0 leading-none transition-colors duration-150 hover:bg-black/5',
      'focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-blue-700',
      'disabled:cursor-default disabled:opacity-50 motion-reduce:transition-none',
    ],
    'companion-ui-step': [
      'grid place-items-center appearance-none border-0 bg-transparent p-0 text-stone-600',
      'cursor-pointer hover:bg-stone-100 active:bg-stone-200 disabled:opacity-40 disabled:cursor-default',
    ],
  },
})
