export interface ReadoutText {
  readonly text: string
  readonly start: number
  readonly end: number
}

interface TextRun {
  readonly node: Text
  readonly local: number
  readonly start: number
  readonly text: string
}

const withoutWhitespace = (text: string) => text.replace(/\s+/gu, '')

const renderedRuns = (root: HTMLElement): readonly TextRun[] => {
  const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  const runs: TextRun[] = []
  let start = 0
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    if (node instanceof Text && !node.parentElement?.closest('button, pre, [data-speech-omit]')) {
      for (const match of node.data.matchAll(/\S+/gu)) {
        const [text] = match
        runs.push({local: match.index, node, start, text})
        start += text.length
      }
    }
  }
  return runs
}

const correspondingStart = (rendered: string, spoken: string, phrase: string, start: number) => {
  if (rendered === spoken) {
    return start
  }
  let renderedIndex = rendered.indexOf(phrase)
  let spokenIndex = spoken.indexOf(phrase)
  while (renderedIndex >= 0 && spokenIndex >= 0 && spokenIndex < start) {
    renderedIndex = rendered.indexOf(phrase, renderedIndex + 1)
    spokenIndex = spoken.indexOf(phrase, spokenIndex + 1)
  }
  return spokenIndex === start ? renderedIndex : -1
}

export const readoutRanges = (root: HTMLElement, reading: ReadoutText): readonly Range[] => {
  const runs = renderedRuns(root)
  const rendered = runs.map((run) => run.text).join('')
  const phrase = withoutWhitespace(reading.text.slice(reading.start, reading.end))
  const prefix = withoutWhitespace(reading.text.slice(0, reading.start))
  const start = correspondingStart(rendered, withoutWhitespace(reading.text), phrase, prefix.length)
  const end = start + phrase.length
  if (start < 0 || start === end) {
    return []
  }
  const ranges = new Map<Text, Range>()
  for (const run of runs) {
    const from = Math.max(run.start, start)
    const to = Math.min(run.start + run.text.length, end)
    if (from < to) {
      const existing = ranges.get(run.node)
      const range = existing ?? root.ownerDocument.createRange()
      if (existing === undefined) {
        range.setStart(run.node, run.local + from - run.start)
        ranges.set(run.node, range)
      }
      range.setEnd(run.node, run.local + to - run.start)
    }
  }
  return [...ranges.values()]
}
