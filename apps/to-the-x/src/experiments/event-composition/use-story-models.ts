import {createSignal, onSettled} from 'solid-js'
import {requestModels} from './request-models'
import type {ModelCatalog, ModelSelection} from './model-contract'
import {readModelPreference, writeModelPreference} from './model-preference'
export const useStoryModels = () => {
  const [catalog, setCatalog] = createSignal<ModelCatalog | null>(null)
  const [selection, setSelection] = createSignal<ModelSelection | null>(null)
  const [failed, setFailed] = createSignal(false)
  onSettled(() => {
    const controller = new AbortController()
    requestModels(controller.signal).then((result) => {
      if (!controller.signal.aborted) {
        setCatalog(result)
        setFailed(result === null)
        const saved = readModelPreference()
        const registered =
          saved !== null &&
          result?.providers.some(
            (entry) => entry.id === saved.provider && entry.models.includes(saved.model),
          )
        setSelection(registered ? saved : (result?.selection ?? null))
      }
    })
    return () => controller.abort()
  })
  const provider = () => catalog()?.providers.find((entry) => entry.id === selection()?.provider)
  const chooseProvider = (id: string) => {
    const selected = catalog()?.providers.find((entry) => entry.id === id)
    const model = selected?.models[0]
    if (selected !== undefined && model !== undefined) {
      const next = {model, provider: selected.id}
      setSelection(next)
      writeModelPreference(next)
    }
  }
  const chooseModel = (model: string) => {
    const current = provider()
    if (current?.models.includes(model)) {
      const next = {model, provider: current.id}
      setSelection(next)
      writeModelPreference(next)
    }
  }
  return {catalog, chooseModel, chooseProvider, failed, provider, selection}
}
export type StoryModels = ReturnType<typeof useStoryModels>
