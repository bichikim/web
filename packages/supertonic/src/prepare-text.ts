import type {SupertonicLanguage} from './language'

const emoji = /[\p{Extended_Pictographic}\p{Emoji_Presentation}]|[#*0-9]\uFE0F?\u20E3/u
const clusters = new Intl.Segmenter(undefined, {granularity: 'grapheme'})

export const stripSpeechEmoji = (input: string): string =>
  emoji.test(input)
    ? Array.from(clusters.segment(input), ({segment}) => (emoji.test(segment) ? '' : segment))
        .join('')
        .replace(/[\p{Zs}\t]+(?=[.!?,;:…])/gu, '')
    : input

/** Prepares normalized, language-tagged text for Supertonic model inputs. */
export const prepareText = (input: string, language: SupertonicLanguage): string => {
  let text = stripSpeechEmoji(input)
    .normalize('NFKD')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{1F1E6}-\u{1F1FF}]+/gu, '')
    .replace(/[–‑—]/gu, '-')
    .replace(/[[\]_|/#→←]/gu, ' ')
    .replace(/[“”]/gu, '"')
    .replace(/[‘’´`]/gu, "'")
    .replace(/[♥☆♡©\\]/gu, '')
    .replace(/\s+/gu, ' ')
    .trim()

  if (!/[.!?;:,'")\]}…。」』】〉》›»]$/u.test(text)) {
    text += '.'
  }

  return `<${language}>${text}</${language}>`
}
