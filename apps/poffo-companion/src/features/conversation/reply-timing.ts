import type {VoiceTiming} from '../../../../poffo/src/companion/reply-stream'

const normalize = (text: string) => text.replace(/[^\p{L}\p{N}]/gu, '').toLowerCase()
const spokenSource = (text: string) => normalize(text.replace(/\[[^\]]*\]/gu, ''))

const alignWords = (text: string, timing: VoiceTiming) => {
  const source = spokenSource(timing.source ?? '')
  if (source === '') {
    return []
  }
  const offsets = Array.from(text.matchAll(/[\p{L}\p{N}]/gu)).flatMap((letter) =>
    Array.from({length: letter[0].toLowerCase().length}, () => letter.index),
  )
  const normalized = normalize(text)
  const anchor = normalized.indexOf(source)
  if (anchor < 0 || normalized.indexOf(source, anchor + 1) >= 0) {
    return []
  }
  let cursor = 0
  const positions: {end: number; start: number; offset: number}[] = []
  const words = timing.words
    .map((word) => ({...word, lettersInWord: spokenSource(word.text)}))
    .filter(({lettersInWord}) => lettersInWord !== '')
  for (const word of words) {
    const {lettersInWord} = word
    if (!source.startsWith(lettersInWord, cursor)) {
      break
    }
    const offset = offsets[anchor + cursor]
    if (offset !== undefined && word.end > word.start) {
      positions.push({end: word.end, offset, start: word.start})
    }
    cursor += lettersInWord.length
  }
  return positions
}

export const createReplyTiming = () => {
  const timings = new Map<number, VoiceTiming>()
  const positions = new Map<number, {text: string; words: ReturnType<typeof alignWords>}>()
  return {
    align(timing: VoiceTiming) {
      const source = timing.source ?? timings.get(timing.sequence)?.source
      timings.set(timing.sequence, {...timing, ...(source === undefined ? {} : {source})})
      positions.delete(timing.sequence)
    },
    position(sequence: number | undefined, audioSeconds: number, text: string) {
      if (sequence === undefined) {
        return null
      }
      const timing = timings.get(sequence)
      if (timing === undefined) {
        return null
      }
      const mapped = positions.get(sequence)
      const words = mapped?.text === text ? mapped.words : alignWords(text, timing)
      if (words !== mapped?.words) {
        positions.set(sequence, {text, words})
      }
      const elapsed = audioSeconds - timing.offset
      return words.find(({end, start}) => elapsed >= start && elapsed < end)?.offset ?? null
    },
  }
}
