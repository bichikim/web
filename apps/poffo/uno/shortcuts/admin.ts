const focus =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700'

export const adminShortcuts = {
  'admin-input': [
    'box-border h-11 w-full min-w-0 rounded-lg border border-solid border-slate-300 bg-white px-3',
    'text-base text-slate-950 disabled:opacity-60',
    focus,
  ],
  'admin-primary': [
    'min-h-11 rounded-lg border-0 bg-teal-800 px-4 py-2 font-semibold text-white hover:bg-teal-900',
    'disabled:bg-slate-100 disabled:text-slate-500',
    focus,
  ],
  'admin-secondary': [
    'min-h-11 rounded-lg border border-solid border-slate-300 bg-white px-4 py-2 font-semibold',
    'text-slate-800 hover:bg-slate-50 disabled:opacity-50',
    focus,
  ],
}
