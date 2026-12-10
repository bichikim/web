import {createMemo, createSignal, onMount} from 'solid-js'
import ash from '../../../../wallpaper-web/public/models/white-cat/model.poffo?url'
import {type CharacterFile, listCharacters, removeCharacter, saveCharacter} from './store'
import {COMPANION_DOCUMENT_LIMITS} from './document-limits'
import type {ParseDocumentErrorCode} from '@winter-love/puppet/player'

const ASH = {id: 'ash', name: 'Ash'}
const SELECTED_CHARACTER = 'poffo-companion:character'
const modelName = (file: File) => file.name.replace(/\.(?:poffo|json)$/iu, '').trim() || 'Poffo'
const importErrors = {
  'invalid-document': '올바른 Poffo 파일을 선택해 주세요.',
  'invalid-json': '올바른 Poffo 파일을 선택해 주세요.',
  'invalid-mask': '캐릭터의 클리핑 마스크 연결이 너무 복잡해요.',
  'invalid-sound': '캐릭터 소리는 크기 제한 안의 내장 WAV 파일이어야 해요.',
  'invalid-texture': '캐릭터 이미지가 너무 크거나 지원하지 않는 형식이에요.',
} satisfies Record<ParseDocumentErrorCode, string>

export const useLibrary = () => {
  const [files, setFiles] = createSignal<readonly CharacterFile[]>([])
  const [selection, setSelection] = createSignal(localStorage.getItem(SELECTED_CHARACTER) ?? ASH.id)
  const [error, setError] = createSignal<string | null>(null)
  const [importing, setImporting] = createSignal(false)
  const characters = createMemo(() => [ASH, ...files()])
  const selected = createMemo(() => characters().find(({id}) => id === selection()) ?? ASH)
  const select = (id: string) => {
    setSelection(id)
    localStorage.setItem(SELECTED_CHARACTER, id)
  }
  onMount(() => {
    listCharacters()
      .then(setFiles)
      .catch(() => setError('캐릭터 보관함을 읽을 수 없어요.'))
  })
  const load = async (id: string): Promise<string | Blob> => {
    if (id === ASH.id) {
      const response = await fetch(ash)
      if (!response.ok) {
        throw new Error('기본 캐릭터를 불러올 수 없어요.')
      }
      return response.blob()
    }
    const file = files().find((entry) => entry.id === id)
    if (file === undefined) {
      throw new Error('캐릭터 파일을 찾지 못했어요.')
    }
    return file.source
  }
  const importFile = async (file: File) => {
    if (importing()) {
      return
    }
    setImporting(true)
    setError(null)
    try {
      const {preparePuppetDocument} = await import('@winter-love/puppet/player')
      const result = await preparePuppetDocument({limits: COMPANION_DOCUMENT_LIMITS, source: file})
      if (!result.ok) {
        setError(importErrors[result.error.code])
        return
      }
      const character = {id: crypto.randomUUID(), name: modelName(file), source: file}
      await saveCharacter(character)
      setFiles((current) => [...current, character])
      select(character.id)
    } catch {
      setError('캐릭터를 등록할 수 없어요.')
    } finally {
      setImporting(false)
    }
  }
  const remove = async (id: string) => {
    if (id === ASH.id) {
      return
    }
    try {
      await removeCharacter(id)
      setFiles((current) => current.filter((entry) => entry.id !== id))
      if (selection() === id) {
        select(ASH.id)
      }
      setError(null)
    } catch {
      setError('캐릭터를 삭제할 수 없어요.')
    }
  }
  return {characters, error, importFile, importing, load, remove, select, selected}
}
