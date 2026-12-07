import {type Phase} from '../duel/types'
import {type ScriptResult} from './execute'
import {type TacticSubmission} from './source'
import {type TacticContext} from './tactic-context'

export interface TacticExecutionRequest extends TacticSubmission {
  readonly context: TacticContext
  readonly phase: Phase
}

export interface TacticExecutor {
  run(request: TacticExecutionRequest): Promise<ScriptResult>
  dispose(): void
}
