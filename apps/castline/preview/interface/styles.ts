// @unocss-include
export const panel = 'rounded-xl border border-solid border-[#30383e] bg-[#141c23]'
const focus = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2'
export const button = [
  'cursor-pointer rounded-md border border-solid border-[#3b4b51] bg-[#202c32] px-3 py-2',
  'text-sm font-semibold text-[#e4ebe7] hover:bg-[#2b3d43]',
  focus,
  'focus-visible:outline-[#99dbc5] disabled:cursor-default disabled:opacity-50',
].join(' ')
export const primary = [
  'cursor-pointer rounded-md border-0 bg-[#a4e7ce] px-4 py-2.5 text-sm',
  'font-bold text-[#132e2a] hover:bg-[#c3f2dc]',
  focus,
  'focus-visible:outline-[#c4f8e8] disabled:cursor-default disabled:opacity-45',
].join(' ')
export const smallLabel = 'text-xs font-semibold text-[#aebabe]'
export const field = [
  'rounded-md border border-solid border-[#47575f] bg-[#101820] px-3 py-2 text-sm text-[#eef1ea]',
  'focus:outline-none focus:border-[#a4e7ce]',
].join(' ')
