import type {TouchJointChain} from '@winter-love/poffo-player/touch/settings'
import ash from './ash.json'

const names = new Map(ash.connections.touch.chains.map(({id, name}) => [id, name]))

interface JointChainLabels {
  readonly builtin: (name: string) => string
  readonly numbered: (ordinal: string) => string
}

export const jointChainName = (
  chain: Pick<TouchJointChain, 'id' | 'name'>,
  labels?: JointChainLabels,
): string => {
  const index = /^legacy-(?<index>\d+)$/u.exec(chain.id)?.groups?.index
  if (index !== undefined && chain.name === `연결 ${index}`) {
    return labels?.numbered(index) ?? chain.name
  }
  return names.get(chain.id) === chain.name
    ? (labels?.builtin(chain.name) ?? chain.name)
    : chain.name
}
