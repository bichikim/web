import wallpaper from '@apps/wallpaper/uno'
import {defineConfig} from 'unocss'

export default defineConfig({
  ...wallpaper,
  content: {filesystem: ['../wallpaper/src/**/*.{ts,tsx}']},
  shortcuts: {
    ...wallpaper.shortcuts,
    'companion-button': [
      'inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-solid',
      'border-transparent bg-transparent px-4 py-2 font-semibold text-sm text-inherit',
      '[font-family:inherit] focus-visible:outline-2 focus-visible:outline-emerald-500 disabled:opacity-50',
    ].join(' '),
    'companion-field': [
      'box-border w-full min-h-11 rounded-xl border border-solid border-stone-300 bg-white',
      'px-3 py-2 text-base [font-family:inherit] focus-visible:outline-2 focus-visible:outline-emerald-600',
    ].join(' '),
  },
})
