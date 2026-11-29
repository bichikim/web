import {createSignal} from 'solid-js'
import {type Phase} from '../duel/types'
import {type Drafts} from './strategy'

const blank: Readonly<Drafts> = {followUp: '', main: '', react: ''}

export function useTactics() {
  const [base, setBase] = createSignal('')
  const [drafts, setDrafts] = createSignal<Drafts>({...blank})

  function editDraft(phase: Phase | null, value: string): void {
    if (phase !== null) {
      setDrafts((previous) => ({...previous, [phase]: value}))
    }
  }

  return {
    base,
    draft: (phase: Phase | null) => (phase === null ? '' : drafts()[phase]),
    editBase: (value: string) => setBase(value),
    editDraft,
    start: (saved = '') => {
      setBase(saved)
      setDrafts({...blank})
    },
  }
}
