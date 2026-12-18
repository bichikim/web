import {createEffect, createSignal} from 'solid-js'

export {type CompanionBackground, findBackground, useCompanionBackground} from './background'
export {backdropMotion} from './backdrop-motion'

const options = [
  {label: '라이트', value: 'light'},
  {label: '다크', value: 'dark'},
] as const
type CompanionTheme = (typeof options)[number]['value']

const STORAGE_KEY = 'poffo-companion:theme'

export const useCompanionTheme = () => {
  const [value, setValue] = createSignal<CompanionTheme>(
    localStorage.getItem(STORAGE_KEY) === 'dark' ? 'dark' : 'light',
  )
  createEffect(() => {
    document.documentElement.dataset.companionTheme = value()
  })
  const select = (theme: CompanionTheme) => {
    localStorage.setItem(STORAGE_KEY, theme)
    setValue(theme)
  }
  return {options, select, value}
}
