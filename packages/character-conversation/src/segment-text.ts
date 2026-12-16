import type {SpeechExpression} from './types'

export interface TextSegment {
  readonly start: number
  readonly end: number
  readonly text: string
  readonly complete: boolean
  readonly emotion?: string | null
}

interface ShortSegmentMerge {
  /** Segments with fewer letters or numbers may join the following segment. */
  readonly minimumSpokenCharacters: number
  /** Maximum joined length, including punctuation and normalized spacing. */
  readonly maximumCharacters: number
}

export interface SpeechSegmentation {
  /** Maximum length of a speech chunk before optional short-sentence merging. */
  readonly maximumSegmentCharacters?: number
  /** Groups by one sentence instead of two when enabled. */
  readonly sentenceBySentence?: boolean
  /** Keeps existing boundaries when omitted. */
  readonly shortSegmentMerge?: ShortSegmentMerge
}

interface SegmentTextOptions extends SpeechSegmentation {
  /** Speakable prose; offsets refer to this unchanged string. */
  readonly text: string
  /** False leaves the unfinished streaming tail open; omission treats the response as complete. */
  readonly complete?: boolean
  readonly expressions?: readonly SpeechExpression[] | undefined
}
const MAXIMUM_LENGTH = 320
const SENTENCE_COUNT = 2
const HIGH_SURROGATE_START = 0xd800
const HIGH_SURROGATE_END = 0xdbff
const SENTENCE_END = /[.!?。！？…][”’"')\]]*\s*$/u
const sentences = new Intl.Segmenter(undefined, {granularity: 'sentence'})

const boundedParts = (text: string, maximum: number): readonly string[] => {
  const parts: string[] = []
  let offset = 0
  while (offset < text.length) {
    const limit = Math.min(text.length, offset + maximum)
    const boundary = limit < text.length ? text.lastIndexOf(' ', limit - 1) : -1
    let end = boundary > offset ? boundary + 1 : limit
    const previous = text.charCodeAt(end - 1)
    if (end < text.length && previous >= HIGH_SURROGATE_START && previous <= HIGH_SURROGATE_END) {
      end -= 1
    }
    parts.push(text.slice(offset, end))
    offset = end
  }
  return parts
}

const segmentParagraphs = (options: SegmentTextOptions, maximum: number): readonly TextSegment[] =>
  Array.from(options.text.matchAll(/[^\n]+/gu)).flatMap((paragraph) => {
    const base = paragraph.index
    const parts = Array.from(sentences.segment(paragraph[0])).flatMap((sentence) =>
      boundedParts(sentence.segment, maximum),
    )
    const result: TextSegment[] = []
    let start = base
    let end = base
    let count = 0
    const flush = (complete: boolean) => {
      const source = options.text.slice(start, end)
      const text = source.trim()
      if (text !== '') {
        const leading = source.length - source.trimStart().length
        result.push({complete, end: start + leading + text.length, start: start + leading, text})
      }
      start = end
      count = 0
    }
    for (const [index, part] of parts.entries()) {
      if (count > 0 && end - start + part.length > maximum) {
        flush(true)
      }
      end += part.length
      count += 1
      const following = index < parts.length - 1
      if (count >= (options.sentenceBySentence ? 1 : SENTENCE_COUNT) || part.length >= maximum) {
        flush(following || options.complete !== false || SENTENCE_END.test(part))
      }
    }
    if (end > start) {
      flush(options.complete !== false || end < options.text.length)
    }
    return result
  })

const mergeShortSegments = (
  segments: readonly TextSegment[],
  source: string,
  options: ShortSegmentMerge,
): readonly TextSegment[] => {
  const merged: TextSegment[] = []
  for (const segment of segments) {
    const previous = merged.at(-1)
    if (
      previous === undefined ||
      previous.emotion !== segment.emotion ||
      (previous.text.match(/[\p{L}\p{N}]/gu)?.length ?? 0) >= options.minimumSpokenCharacters
    ) {
      merged.push(segment)
    } else {
      const text = source.slice(previous.start, segment.end)
      if (Array.from(text.replace(/\s+/gu, ' ')).length <= options.maximumCharacters) {
        merged[merged.length - 1] = {...segment, start: previous.start, text}
      } else {
        merged.push(segment)
      }
    }
  }
  return merged
}

/** Groups prose while preserving offsets into the original text. */
export const segmentText = (options: SegmentTextOptions): readonly TextSegment[] => {
  const limit = options.maximumSegmentCharacters
  const maximum = Math.max(2, Math.min(MAXIMUM_LENGTH, Math.floor(limit || MAXIMUM_LENGTH)))
  const segments =
    options.expressions === undefined
      ? segmentParagraphs(options, maximum)
      : options.expressions.flatMap(({emotion, end, start}) => {
          const text = options.text.slice(start, end)
          return options.sentenceBySentence === true || limit !== undefined
            ? segmentParagraphs({...options, complete: true, text}, maximum).map((segment) => ({
                ...segment,
                emotion,
                end: start + segment.end,
                start: start + segment.start,
              }))
            : [{complete: true, emotion, end, start, text}]
        })
  const merge = options.shortSegmentMerge
  return merge === undefined
    ? segments
    : mergeShortSegments(segments, options.text, {
        ...merge,
        maximumCharacters:
          limit === undefined
            ? merge.maximumCharacters
            : Math.min(merge.maximumCharacters, maximum),
      })
}
