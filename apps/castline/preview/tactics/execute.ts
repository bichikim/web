import ts from '@typescript/typescript6'
import {BASE_SCRIPT_LIMIT, SCRIPT_LIMIT} from '../duel/catalog.ts'
import type {Order, Phase} from '../duel/types'
import {isOrder, tacticApi} from './api.ts'
import type {TacticContext} from './tactic-context'
import {normalize, scriptLength, type TacticCondition, type TacticTrace} from './source.ts'

export interface Issue {
  line: number
  column: number
  message: string
  editor?: 'base'
}
export type ScriptResult =
  | {ok: true; orders: readonly Order[]; trace: TacticTrace}
  | {ok: false; issue: Issue}

type Scope = ReadonlyMap<string, unknown>[]

type Returned = {value: unknown}

type NumericOperation<Value> = (left: number, right: number) => Value

const MAX_STRING_LENGTH = 4_096
const blockedKeys = new Set(['__proto__', 'constructor', 'prototype'])
const traceLimit = 12
const conditionLimit = 140
const arithmetic = new Map<number, NumericOperation<number>>([
  [ts.SyntaxKind.AsteriskToken, (left, right) => left * right],
  [ts.SyntaxKind.SlashToken, (left, right) => left / right],
  [ts.SyntaxKind.PercentToken, (left, right) => left % right],
  [ts.SyntaxKind.MinusToken, (left, right) => left - right],
])
const comparisons = new Map<number, NumericOperation<boolean>>([
  [ts.SyntaxKind.GreaterThanToken, (left, right) => left > right],
  [ts.SyntaxKind.GreaterThanEqualsToken, (left, right) => left >= right],
  [ts.SyntaxKind.LessThanToken, (left, right) => left < right],
  [ts.SyntaxKind.LessThanEqualsToken, (left, right) => left <= right],
])

class ScriptError extends Error {
  readonly issue: Issue

  constructor(issue: Issue) {
    super(issue.message)
    this.issue = issue
  }
}

function sourcePosition(file: ts.SourceFile, index: number, message: string): Issue {
  const {line, character} = file.getLineAndCharacterOfPosition(index)
  return {
    column: character + 1,
    ...(file.fileName === 'base.ts' ? {editor: 'base' as const} : {}),
    line: line + 1,
    message,
  }
}

function parseScript(source: string, fileName: 'base.ts' | 'tactic.ts'): ts.SourceFile {
  const base = fileName === 'base.ts'
  const limit = base ? BASE_SCRIPT_LIMIT : SCRIPT_LIMIT
  if (scriptLength(source) > limit) {
    throw new ScriptError({
      column: 1,
      ...(base ? {editor: 'base'} : {}),
      line: 1,
      message: `${base ? '기본 전술은' : '단계별로'} ${limit}자까지 입력할 수 있습니다.`,
    })
  }
  const file = ts.createSourceFile(
    fileName,
    normalize(source),
    ts.ScriptTarget.ESNext,
    true,
    ts.ScriptKind.TS,
  )
  const parsed = file as ts.SourceFile & {readonly parseDiagnostics: readonly ts.Diagnostic[]}
  const [syntax] = parsed.parseDiagnostics
  if (syntax) {
    throw new ScriptError(
      sourcePosition(
        file,
        syntax.start ?? 0,
        ts.flattenDiagnosticMessageText(syntax.messageText, ' '),
      ),
    )
  }
  return file
}

function baseDeclaration(node: ts.Statement): boolean {
  return (
    ts.isFunctionDeclaration(node) ||
    ts.isVariableStatement(node) ||
    ts.isTypeAliasDeclaration(node) ||
    ts.isInterfaceDeclaration(node) ||
    ts.isEmptyStatement(node)
  )
}

const canRead = (value: unknown, key: string): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !blockedKeys.has(key) && Object.hasOwn(value, key)

function readValue(value: unknown, key: string): unknown {
  if (typeof value === 'string' && key === 'length') {
    return value.length
  }
  if (typeof value !== 'object' || value === null || blockedKeys.has(key)) {
    throw new Error(`읽을 수 없는 속성: ${key}`)
  }
  return canRead(value, key) ? value[key] : undefined
}

function readName(node: ts.Node): string {
  if (ts.isIdentifier(node) || ts.isStringLiteral(node) || ts.isNumericLiteral(node)) {
    return node.text
  }
  throw new Error('변수명 또는 문자열 이름을 사용하세요.')
}

function lookup(scopes: Scope, name: string): unknown {
  for (const scope of scopes) {
    if (scope.has(name)) {
      return scope.get(name)
    }
  }
  throw new Error(`알 수 없는 이름: ${name}`)
}

function boundedString(length: number): void {
  if (length > MAX_STRING_LENGTH) {
    throw new Error('전술의 중간 문자열 한도를 넘었습니다.')
  }
}

function scalarValue(value: unknown): string | number | boolean | null | undefined {
  if (value === null || value === undefined) {
    return value
  }
  if (typeof value === 'string') {
    boundedString(value.length)
    return value
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return value
  }
  throw new Error('숫자나 문자열로 바꿀 수 없는 전술 값입니다.')
}

function valueOfBinary(kind: number, left: unknown, right: () => unknown): unknown {
  switch (kind) {
    case ts.SyntaxKind.AmpersandAmpersandToken:
      return left && right()
    case ts.SyntaxKind.BarBarToken:
      return left || right()
    case ts.SyntaxKind.QuestionQuestionToken:
      return left ?? right()
    case ts.SyntaxKind.EqualsEqualsToken:
    case ts.SyntaxKind.EqualsEqualsEqualsToken:
      return left === right()
    case ts.SyntaxKind.ExclamationEqualsToken:
    case ts.SyntaxKind.ExclamationEqualsEqualsToken:
      return left !== right()
    case ts.SyntaxKind.PlusToken: {
      const value = right()
      if (typeof left === 'string' || typeof value === 'string') {
        const prefix = String(scalarValue(left))
        const suffix = String(scalarValue(value))
        boundedString(prefix.length + suffix.length)
        return prefix + suffix
      }
      return Number(scalarValue(left)) + Number(scalarValue(value))
    }
    default: {
      const operation = arithmetic.get(kind) ?? comparisons.get(kind)
      if (operation) {
        return operation(Number(scalarValue(left)), Number(scalarValue(right())))
      }
      throw new Error('이 연산자는 사용할 수 없습니다.')
    }
  }
}

// eslint-disable-next-line max-lines-per-function -- All syntax handlers share this execution budget and lexical scope.
export function execute(
  source: string,
  context: TacticContext,
  phase: Phase,
  base = '',
): ScriptResult {
  let budget = 1200
  let depth = 0
  const maxDepth = 24
  const position: {node: ts.Node | null} = {node: null}
  let declaring = true
  const orders: Order[] = []
  const trace = {conditions: [] as TacticCondition[], omitted: 0}
  const root = new Map<string, unknown>(
    Object.entries(
      tacticApi(context, (action) => {
        if (declaring) {
          throw new Error('기본 전술의 주문은 단계 함수 안에서 시전하세요.')
        }
        orders.push(action)
        return action
      }),
    ),
  )
  const foundation = new Map<string, unknown>()
  const local = new Map<string, unknown>()
  const scopes: Scope = [local, foundation, root]

  function visit(node: ts.Node): void {
    position.node = node
    budget -= 1
    if (budget < 0) {
      throw new Error('전술 실행 한도를 넘었습니다. 반복 횟수를 줄이세요.')
    }
  }

  function fn(
    params: readonly ts.ParameterDeclaration[],
    body: ts.ConciseBody,
    enclosing: Scope,
  ): (...args: unknown[]) => unknown {
    return (...args) => {
      depth += 1
      if (depth > maxDepth) {
        throw new Error('함수 호출 깊이가 너무 큽니다.')
      }
      const used = new Map(params.map((param, index) => [readName(param.name), args[index]]))
      const scope = [used, ...enclosing]
      try {
        return ts.isBlock(body)
          ? statements(body.statements, scope, used)?.value
          : expression(body, scope)
      } finally {
        depth -= 1
      }
    }
  }

  const unhandled = Symbol('unhandled')
  function scalar(node: ts.Expression, scope: Scope): unknown {
    if (ts.isIdentifier(node)) {
      return node.text === 'undefined' ? undefined : lookup(scope, node.text)
    }
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      return node.text
    }
    if (ts.isNumericLiteral(node)) {
      return Number(node.text)
    }
    if (node.kind === ts.SyntaxKind.TrueKeyword || node.kind === ts.SyntaxKind.FalseKeyword) {
      return node.kind === ts.SyntaxKind.TrueKeyword
    }
    if (node.kind === ts.SyntaxKind.NullKeyword) {
      return null
    }
    if (
      ts.isParenthesizedExpression(node) ||
      ts.isAsExpression(node) ||
      ts.isSatisfiesExpression(node) ||
      ts.isNonNullExpression(node)
    ) {
      return expression(node.expression, scope)
    }
    return unhandled
  }

  function collection(node: ts.Expression, scope: Scope): unknown {
    if (ts.isConditionalExpression(node)) {
      return expression(
        evaluateCondition(node.condition, scope) ? node.whenTrue : node.whenFalse,
        scope,
      )
    }
    if (ts.isArrayLiteralExpression(node)) {
      return node.elements.map((element) => expression(element, scope))
    }
    if (ts.isObjectLiteralExpression(node)) {
      return Object.fromEntries(
        node.properties.map((property) => {
          if (ts.isPropertyAssignment(property)) {
            return [readName(property.name), expression(property.initializer, scope)]
          }
          if (ts.isShorthandPropertyAssignment(property)) {
            return [property.name.text, lookup(scope, property.name.text)]
          }
          throw new Error('객체에는 이름과 값만 적으세요.')
        }),
      )
    }
    return unhandled
  }

  function evaluateCondition(node: ts.Expression, scope: Scope): boolean {
    const matched = Boolean(expression(node, scope))
    if (trace.conditions.length >= traceLimit) {
      trace.omitted += 1
    } else {
      const file = node.getSourceFile()
      const label = node.getText(file).replace(/\s+/gu, ' ')
      trace.conditions.push({
        editor: file.fileName === 'base.ts' ? 'base' : 'phase',
        expression: label.length > conditionLimit ? `${label.slice(0, conditionLimit)}…` : label,
        line: file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1,
        matched,
      })
    }
    return matched
  }

  function member(node: ts.Expression, scope: Scope): unknown {
    if (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) {
      const value = expression(node.expression, scope)
      if (node.questionDotToken && (value === null || value === undefined)) {
        return undefined
      }
      position.node = node
      const key = ts.isPropertyAccessExpression(node)
        ? node.name.text
        : String(scalarValue(expression(node.argumentExpression, scope)))
      return readValue(value, key)
    }
    if (ts.isPrefixUnaryExpression(node)) {
      const value = expression(node.operand, scope)
      switch (node.operator) {
        case ts.SyntaxKind.ExclamationToken:
          return !value
        case ts.SyntaxKind.MinusToken:
          return -Number(scalarValue(value))
        case ts.SyntaxKind.PlusToken:
          return Number(scalarValue(value))
        default:
          throw new Error('이 단항 연산자는 사용할 수 없습니다.')
      }
    }
    return unhandled
  }

  function expression(node: ts.Expression, scope: Scope): unknown {
    visit(node)
    for (const read of [scalar, collection, member]) {
      const value = read(node, scope)
      if (value !== unhandled) {
        return value
      }
    }
    if (ts.isBinaryExpression(node)) {
      return valueOfBinary(node.operatorToken.kind, expression(node.left, scope), () =>
        expression(node.right, scope),
      )
    }
    if (ts.isArrowFunction(node) || ts.isFunctionExpression(node)) {
      return fn(node.parameters, node.body, scope)
    }
    if (ts.isCallExpression(node)) {
      const callable: unknown = expression(node.expression, scope)
      const args = node.arguments.map((argument) => expression(argument, scope))
      position.node = node
      if (typeof callable !== 'function') {
        throw new Error('호출 가능한 전술 함수를 사용하세요.')
      }
      return (callable as (...values: unknown[]) => unknown)(...args)
    }
    throw new Error('지원하는 TypeScript 표현식이 아닙니다.')
  }

  function statements(
    nodes: readonly ts.Statement[],
    scope: Scope,
    variables: Map<string, unknown>,
  ): Returned | null {
    for (const node of nodes) {
      const result = statement(node, scope, variables)
      if (result) {
        return result
      }
    }
    return null
  }

  function forEachValue(
    node: ts.ForOfStatement,
    declarations: ts.VariableDeclarationList,
    scope: Scope,
  ): Returned | null {
    const values = expression(node.expression, scope)
    const [declaration] = declarations.declarations
    if (!Array.isArray(values) || !declaration || node.awaitModifier) {
      throw new Error('for … of에는 전장 목록이나 배열을 사용하세요.')
    }
    const name = readName(declaration.name)
    for (const value of values) {
      const iteration = new Map<string, unknown>([[name, value]])
      const result = statement(node.statement, [iteration, ...scope], iteration)
      if (result) {
        return result
      }
    }
    return null
  }

  function statement(
    node: ts.Statement,
    scope: Scope,
    variables: Map<string, unknown>,
  ): Returned | null {
    visit(node)
    if (ts.isFunctionDeclaration(node) && node.name && node.body && !node.asteriskToken) {
      variables.set(node.name.text, fn(node.parameters, node.body, scope))
    } else if (ts.isVariableStatement(node)) {
      for (const declaration of node.declarationList.declarations) {
        variables.set(
          readName(declaration.name),
          declaration.initializer ? expression(declaration.initializer, scope) : undefined,
        )
      }
    } else if (ts.isExpressionStatement(node)) {
      expression(node.expression, scope)
    } else if (ts.isReturnStatement(node)) {
      return {value: node.expression ? expression(node.expression, scope) : undefined}
    } else if (ts.isIfStatement(node)) {
      const chosen = evaluateCondition(node.expression, scope)
        ? node.thenStatement
        : node.elseStatement
      return chosen ? statement(chosen, scope, variables) : null
    } else if (ts.isForOfStatement(node) && ts.isVariableDeclarationList(node.initializer)) {
      return forEachValue(node, node.initializer, scope)
    } else if (ts.isBlock(node)) {
      const inner = new Map<string, unknown>()
      return statements(node.statements, [inner, ...scope], inner)
    } else if (
      !ts.isEmptyStatement(node) &&
      !ts.isTypeAliasDeclaration(node) &&
      !ts.isInterfaceDeclaration(node)
    ) {
      throw new Error(
        '지원하는 TypeScript 문법이 아닙니다. if, for … of, 함수와 변수를 사용할 수 있습니다.',
      )
    }
    return null
  }

  function runTactics(): ScriptResult {
    const baseFile = parseScript(base, 'base.ts')
    const file = parseScript(source, 'tactic.ts')
    const invalid = baseFile.statements.find((node) => !baseDeclaration(node))
    if (invalid) {
      throw new ScriptError(
        sourcePosition(
          baseFile,
          invalid.getStart(),
          '기본 전술의 최상위에는 함수와 변수를 정의하세요.',
        ),
      )
    }
    statements(baseFile.statements, [foundation, root], foundation)
    declaring = false
    position.node = file
    const usePhase = file.text.trim().length > 0
    const returned = usePhase ? statements(file.statements, scopes, local) : null
    const select = (usePhase ? local : foundation).get(phase)
    const picked: unknown =
      typeof select === 'function' && orders.length === 0 && returned === null
        ? (select as () => unknown)()
        : returned?.value
    if (picked !== undefined && picked !== null && !isOrder(picked)) {
      throw new Error('단계 함수는 주문 또는 빈 값을 반환해야 합니다.')
    }
    if (isOrder(picked) && !orders.includes(picked)) {
      orders.push(picked)
    }
    const mode = usePhase
      ? 'phase'
      : base.trim()
        ? typeof select === 'function'
          ? 'base'
          : 'missing-handler'
        : 'empty'
    return {ok: true, orders, trace: {...trace, mode, orderCount: orders.length}}
  }

  try {
    return runTactics()
  } catch (error) {
    if (error instanceof ScriptError) {
      return {issue: error.issue, ok: false}
    }
    const message = error instanceof Error ? error.message : '전술을 실행할 수 없습니다.'
    const {node} = position
    const issue = node
      ? sourcePosition(node.getSourceFile(), node.getStart(), message)
      : {column: 1, line: 1, message}
    return {issue, ok: false}
  }
}
