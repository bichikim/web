export interface TacticSubmission {
  readonly source: string
  readonly base?: string
}

export interface TacticCondition {
  readonly editor: 'base' | 'phase'
  readonly expression: string
  readonly line: number
  readonly matched: boolean
}

export interface TacticTrace {
  readonly mode: 'base' | 'empty' | 'missing-handler' | 'phase' | 'skip'
  readonly conditions: readonly TacticCondition[]
  readonly omitted: number
  readonly orderCount: number
}

export const skippedTactic: TacticTrace = {conditions: [], mode: 'skip', omitted: 0, orderCount: 0}

export const normalize = (source: string): string => source.replace(/\r\n?/gu, '\n')
export const scriptLength = (source: string): number => Array.from(normalize(source)).length
