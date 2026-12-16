import {createEffect, createMemo, createSignal, onCleanup, onMount} from 'solid-js'
import ash from '../../../../wallpaper-web/public/models/white-cat/model.poffo?url'
import ashPoster from '../../../../wallpaper-web/public/models/white-cat/poster.webp?inline'
import {
  type CharacterFile,
  listCharacters,
  removeCharacter,
  saveCharacter,
  saveCharacterSilhouette,
} from './store'
import {BUNDLED_CHARACTER_LIMITS, COMPANION_DOCUMENT_LIMITS} from './document-limits'
import type {ParseDocumentErrorCode, PreparedPuppetDocument} from '@winter-love/puppet/player'
import type {PuppetAssetSource} from '@winter-love/poffo-player'
import {renderCharacterSilhouette} from './render-character-silhouette'

const ASH: Omit<CharacterFile, 'source'> = {id: 'ash', name: 'Ash'}
const SELECTED_CHARACTER = 'poffo-companion:character'
const modelName = (file: File) => file.name.replace(/\.(?:poffo|json)$/iu, '').trim() || 'Poffo'
const importErrors = {
  'invalid-document': '올바른 Poffo 파일을 선택해 주세요.',
  'invalid-json': '올바른 Poffo 파일을 선택해 주세요.',
  'invalid-mask': '캐릭터의 클리핑 마스크 연결이 너무 복잡해요.',
  'invalid-sound': '캐릭터 소리는 크기 제한 안의 내장 WAV 파일이어야 해요.',
  'invalid-texture': '캐릭터 이미지가 너무 크거나 지원하지 않는 형식이에요.',
} satisfies Record<ParseDocumentErrorCode, string>

const prepare = async (source: Blob, limits = COMPANION_DOCUMENT_LIMITS) => {
  const {preparePuppetDocument} = await import('@winter-love/puppet/player')
  return preparePuppetDocument({binaryTextures: true, limits, source})
}

interface PreparedCharacter {
  readonly id: string
  readonly document: PreparedPuppetDocument
}

export const useLibrary = () => {
  const [files, setFiles] = createSignal<readonly CharacterFile[]>([])
  const [loaded, setLoaded] = createSignal(false)
  const [selection, setSelection] = createSignal(localStorage.getItem(SELECTED_CHARACTER) ?? ASH.id)
  const [error, setError] = createSignal<string | null>(null)
  const [importing, setImporting] = createSignal(false)
  const [mask, setMask] = createSignal<string>()
  let imported: PreparedCharacter | undefined
  let pendingSilhouette: PreparedCharacter | undefined
  const characters = createMemo(() => [ASH, ...files()])
  const selected = createMemo(() => characters().find(({id}) => id === selection()) ?? ASH)
  const assetId = () => (loaded() || selection() === ASH.id ? selected().id : null)
  const silhouette = () => (assetId() === ASH.id ? ashPoster : mask())
  createEffect(() => {
    const image = selected().silhouette
    const url = image === undefined ? undefined : URL.createObjectURL(image)
    setMask(url)
    if (url !== undefined) {
      onCleanup(() => URL.revokeObjectURL(url))
    }
  })
  const select = (id: string) => {
    setSelection(id)
    localStorage.setItem(SELECTED_CHARACTER, id)
  }
  onMount(() => {
    listCharacters()
      .then(setFiles)
      .catch(() => setError('캐릭터 보관함을 읽을 수 없어요.'))
      .finally(() => setLoaded(true))
  })
  const load = async (id: string): Promise<PuppetAssetSource> => {
    if (id === ASH.id) {
      const response = await fetch(ash)
      if (!response.ok) {
        throw new Error('기본 캐릭터를 불러올 수 없어요.')
      }
      const result = await prepare(await response.blob(), BUNDLED_CHARACTER_LIMITS)
      if (!result.ok) {
        throw new Error(importErrors[result.error.code])
      }
      return result.document
    }
    const file = files().find((entry) => entry.id === id)
    if (file === undefined) {
      throw new Error('캐릭터 파일을 찾지 못했어요.')
    }
    if (imported?.id === id) {
      const {document} = imported
      imported = undefined
      return document
    }
    if (file.silhouette !== undefined) {
      return file.source
    }
    const result = await prepare(file.source)
    if (!result.ok) {
      throw new Error(importErrors[result.error.code])
    }
    if (selection() === id) {
      pendingSilhouette = {document: result.document, id}
    }
    return result.document
  }
  const cacheSilhouette = (id: string) => {
    if (pendingSilhouette?.id !== id) {
      return
    }
    const {document} = pendingSilhouette
    pendingSilhouette = undefined
    renderCharacterSilhouette(document)
      .then(async (image) => {
        if (image !== undefined) {
          await saveCharacterSilhouette(id, image)
          setFiles((current) =>
            current.map((file) => (file.id === id ? {...file, silhouette: image} : file)),
          )
        }
      })
      .catch((cause: unknown) => console.warn('Cannot cache the character silhouette', cause))
  }
  const importFile = async (file: File) => {
    if (importing()) {
      return
    }
    setImporting(true)
    setError(null)
    try {
      const result = await prepare(file)
      if (!result.ok) {
        setError(importErrors[result.error.code])
        return
      }
      const image = await renderCharacterSilhouette(result.document).catch(() => undefined)
      const character = {
        id: crypto.randomUUID(),
        name: modelName(file),
        ...(image === undefined ? {} : {silhouette: image}),
        source: file,
      }
      await saveCharacter(character)
      imported = {document: result.document, id: character.id}
      if (image === undefined) {
        pendingSilhouette = imported
      }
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
  return {
    assetId,
    cacheSilhouette,
    characters,
    error,
    importFile,
    importing,
    load,
    remove,
    select,
    selected,
    silhouette,
  }
}
