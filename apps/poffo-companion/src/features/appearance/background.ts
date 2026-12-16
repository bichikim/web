import {createSignal} from 'solid-js'
import blueLetterPaper from './assets/blue-letter-paper.webp?url'
import creamLilacNotebook from './assets/cream-lilac-notebook.webp?url'
import profile from './assets/profile.webp?url'

const options = [
  {
    label: '프로필 배경',
    positionX: 0.5,
    source: profile,
    value: 'wallpaper-profile',
  },
  {
    label: '하늘색 편지지',
    positionX: 0.5,
    source: blueLetterPaper,
    value: 'blue-letter-paper',
  },
  {
    label: '라일락 점선 노트',
    positionX: 0.5,
    source: creamLilacNotebook,
    value: 'cream-lilac-notebook',
  },
] as const

export type CompanionBackground = (typeof options)[number]

export const findBackground = (value: string | null | undefined): CompanionBackground =>
  options.find((option) => option.value === value) ?? options[0]

const STORAGE_KEY = 'poffo-companion:background'

export const useCompanionBackground = () => {
  const [value, setValue] = createSignal<CompanionBackground['value']>(
    findBackground(localStorage.getItem(STORAGE_KEY)).value,
  )
  const select = (background: CompanionBackground['value']) => {
    localStorage.setItem(STORAGE_KEY, background)
    setValue(background)
  }
  return {options, select, value}
}
