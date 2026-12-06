type Values = Readonly<Record<string, number>>

export function formula(value: number | string, references: Values): number {
  if (typeof value === 'number') {
    return value
  }

  const tokens = value.match(/\{[^{}]+\}|\d+(?:\.\d+)?|[a-z]+|[()+\-*/,]/gu) ?? []
  let index = 0

  function nextToken(): string | undefined {
    const token = tokens[index]
    index += 1
    return token
  }

  function take(expected: string): void {
    if (nextToken() !== expected) {
      throw new Error(`잘못된 수식: ${value}`)
    }
  }

  function atom(): number {
    const token = nextToken() ?? ''
    if (token === '-') {
      return -atom()
    }
    if (token === '(') {
      const group = expression()
      take(')')
      return group
    }
    if (token.startsWith('{')) {
      return references[token.slice(1, -1)] ?? Number.NaN
    }
    if (token === 'floor' || token === 'round' || token === 'max') {
      take('(')
      const first = expression()
      if (token === 'max') {
        take(',')
        const second = expression()
        take(')')
        return Math.max(first, second)
      }
      take(')')
      return token === 'floor' ? Math.floor(first) : Math.round(first)
    }
    return Number(token || Number.NaN)
  }

  function product(): number {
    let result = atom()
    while (tokens[index] === '*' || tokens[index] === '/') {
      const operator = nextToken()
      const operand = atom()
      result = operator === '*' ? result * operand : result / operand
    }
    return result
  }

  function expression(): number {
    let result = product()
    while (tokens[index] === '+' || tokens[index] === '-') {
      const operator = nextToken()
      const operand = product()
      result = operator === '+' ? result + operand : result - operand
    }
    return result
  }

  const result = expression()
  if (!Number.isFinite(result) || index !== tokens.length) {
    throw new Error(`계산할 수 없는 마법 수식: ${value}`)
  }
  return result
}
