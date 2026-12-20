import {tossDeploymentIdSchema} from 'src/features/calendar/toss-return'
import {createOpaqueToken} from 'src/server/utils/token'

export type TossCalendarTarget =
  | {readonly kind: 'toss'}
  | {readonly deploymentId: string; readonly kind: 'toss-private'}

const TOSS_STATE =
  /^(?<target>toss|toss-private)(?:\.(?<deploymentId>[a-fA-F0-9-]{36}))?\.[A-Za-z0-9_-]{43}$/u

export const createCalendarOAuthState = (target: TossCalendarTarget | undefined): string => {
  const state = createOpaqueToken()
  switch (target?.kind) {
    case 'toss':
      return `toss.${state}`
    case 'toss-private':
      return `toss-private.${target.deploymentId}.${state}`
    default:
      return state
  }
}

export const readTossCalendarStateTarget = (state: string): TossCalendarTarget | undefined => {
  const match = TOSS_STATE.exec(state)?.groups
  if (match?.target === 'toss' && match.deploymentId === undefined) {
    return {kind: 'toss'}
  }
  const deploymentId = tossDeploymentIdSchema.safeParse(match?.deploymentId)
  if (match?.target === 'toss-private' && deploymentId.success) {
    return {deploymentId: deploymentId.data, kind: 'toss-private'}
  }
  return undefined
}
