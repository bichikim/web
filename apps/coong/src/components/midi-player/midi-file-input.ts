import {createMemo, createSignal, onCleanup} from 'solid-js'
import {MaybeAccessor, resolveAccessor, useEvent} from '@winter-love/solid-use'
import {loadMidi} from 'src/utils/midi-reader'
import {getWindow, isNotNull} from '@winter-love/utils'
import type {Midi} from '@winter-love/tonejs-midi'
import {MusicInfo} from 'src/components/midi-player/SFileItem'
import {SampleStart} from './types'

const IMPORT_ID_WORD_COUNT = 4
const HEXADECIMAL_RADIX = 16

export interface MidiFileInputOptions {
  maxFileSize?: number
  onAdd?: (value: MusicInfo[]) => void
  onClick?: (event: PointerEvent) => void
}

export const useMidiFileInput = (
  element: MaybeAccessor<HTMLElement | null>,
  options: MidiFileInputOptions = {},
) => {
  const inputElement = resolveAccessor(element)
  const [isFocused, setIsFocused] = createSignal(false)
  const [touchId, setTouchId] = createSignal<number | null>(null)
  const [isDragOver, setIsDragOver] = createSignal(false)

  let isCleanup = false

  const handleInputFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) {
      return
    }

    const promiseList: Promise<{midi: Midi; name: string} | undefined>[] = []

    // FileList 는 이터레이블이 아닙니다
    for (const file of files) {
      promiseList.push(loadMidi(file, options.maxFileSize))
    }

    const midis = await Promise.all(promiseList)

    if (isCleanup) {
      return
    }

    const samples: MusicInfo[] = midis
      .map((midiFile): MusicInfo | null => {
        if (!midiFile) {
          return null
        }

        const {name, midi} = midiFile
        const {header} = midi

        const pianoTracks = midi.tracks.filter((track) => track.instrument.family === 'piano')
        const midiData = pianoTracks.map((track) =>
          track.notes.map(
            (note): SampleStart => ({
              duration: note.duration,
              note: note.name,
              time: note.time,
              velocity: note.velocity,
            }),
          ),
        )
        const totalDuration = pianoTracks.reduce(
          (duration, track) => Math.max(duration, track.duration),
          0,
        )

        const [singleTrack] = midi.tracks

        if (!singleTrack) {
          return null
        }

        return {
          ext: 'midi',
          header,
          id: Array.from(
            globalThis.crypto.getRandomValues(new Uint32Array(IMPORT_ID_WORD_COUNT)),
            (value) => value.toString(HEXADECIMAL_RADIX),
          ).join('-'),
          midi: midiData,
          name: name.replace(/\.mid$/u, ''),
          totalDuration,
        }
      })
      .filter(isNotNull)

    options.onAdd?.(samples)
  }

  const globalTarget = createMemo(() => (touchId() === null ? null : getWindow()))
  const getTrackedTouch = (event: TouchEvent) =>
    Array.from(event.changedTouches).find((touch) => touch.identifier === touchId())

  useEvent(globalTarget, 'touchend', (event) => {
    const touch = getTrackedTouch(event)
    if (touch === undefined) {
      return
    }
    const input = inputElement()
    if (input?.ownerDocument.elementFromPoint(touch.clientX, touch.clientY) === input) {
      input?.click()
    }
    setTouchId(null)
  })
  useEvent(globalTarget, 'touchcancel', (event) => {
    if (getTrackedTouch(event) !== undefined) {
      setTouchId(null)
    }
  })

  onCleanup(() => {
    isCleanup = true
  })

  const handleInputClick: (event: any) => void = (event: PointerEvent) => {
    options.onClick?.(event)

    // 터치 끝날 시 클릭 방지 터치가 시작된후 바로 그 시작된 엘리먼트 자리에 다른 엘리먼트가 있을 경우 클릭 방지
    if (touchId() === null && event.pointerType === 'touch') {
      event.preventDefault()
    }

    setTouchId(null)
  }

  const handleTouchStart = (event: TouchEvent) => {
    if (touchId() === null) {
      setTouchId(event.changedTouches[0]?.identifier ?? null)
    }
  }

  const handleDragOver = () => {
    setIsDragOver(true)
  }

  const handleDragLeave = () => {
    setIsDragOver(false)
  }

  const handleDrop = () => {
    setIsDragOver(false)
  }

  const handleFocus = () => {
    setIsFocused(true)
  }

  const handleBlur = () => {
    setIsFocused(false)
  }

  return {
    handleBlur,
    handleDragLeave,
    handleDragOver,
    handleDrop,
    handleFocus,
    handleInputClick,
    handleInputFiles,
    handleTouchStart,
    isDragOver,
    isFocused,
  }
}
