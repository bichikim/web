import {describe, expect, it} from 'vitest'
import {createDuel} from '../../duel/resolve-phase'
import {execute} from '../execute'
import {tacticContext} from '../tactic-context'

const context = () => tacticContext(createDuel(), 'wizard')

describe('execute', () => {
  it('should use the current phase’s TypeScript conditions to select a spell', () => {
    const script =
      'const mana: number = battle.self().mana\nif (mana >= 2) cast("fire-bolt", "enemy")'
    expect(execute(script, context(), 'main')).toMatchObject({
      ok: true,
      orders: [{id: 'fire-bolt'}],
    })
  })

  it('should support named phase functions and bounded for-of loops', () => {
    const script =
      'export function react() {for(const x of [0,1]) if(x===1) return magic.quickGuard()}'
    expect(execute(script, context(), 'react')).toMatchObject({
      ok: true,
      orders: [{id: 'quick-guard'}],
    })
  })

  it('should collect every spell in call order and avoid repeating a returned cast', () => {
    const script = `function main() {
      magic.bolt('fire')
      return cast('mana-spirit', 'self', 'left')
    }`
    expect(execute(script, context(), 'main')).toMatchObject({
      ok: true,
      orders: [{id: 'fire-bolt'}, {id: 'mana-spirit'}],
    })
  })

  it('should run the base handler only when the phase editor is blank', () => {
    const base = "function main() { cast('fire-bolt', 'enemy') }"
    expect(execute(' \n ', context(), 'main', base)).toMatchObject({
      ok: true,
      orders: [{id: 'fire-bolt'}],
    })
    expect(execute("if (false) cast('fire-bolt', 'enemy')", context(), 'main', base)).toMatchObject(
      {
        ok: true,
        orders: [],
        trace: {
          conditions: [{editor: 'phase', expression: 'false', line: 1, matched: false}],
          mode: 'phase',
        },
      },
    )
  })

  it('should show which condition in the base code ran and its result', () => {
    const base = 'function followUp() {\n  if (battle.ground().frozen) magic.iceCover()\n}'
    expect(execute('', context(), 'followUp', base)).toMatchObject({
      ok: true,
      orders: [],
      trace: {
        conditions: [
          {editor: 'base', expression: 'battle.ground().frozen', line: 2, matched: false},
        ],
        mode: 'base',
      },
    })
  })

  it('should let a phase tactic use base helpers without overwriting the base handler', () => {
    const base = "function main() { magic.guard() }\nfunction strike() { magic.bolt('fire') }"
    expect(execute('strike()', context(), 'main', base)).toMatchObject({
      ok: true,
      orders: [{id: 'fire-bolt'}],
    })
  })

  it('should report a base editor location and prevent declarations from emitting spells', () => {
    expect(execute('', context(), 'main', 'const castNow = magic.guard()')).toMatchObject({
      issue: {editor: 'base', line: 1},
      ok: false,
    })
    expect(execute('', context(), 'main', '\nfunction main(')).toMatchObject({
      issue: {editor: 'base', line: 2},
      ok: false,
    })
  })

  it('should count the base and phase code against independent limits', () => {
    const base = `//${'🔥'.repeat(1198)}`
    expect(execute(`//${'🔥'.repeat(398)}`, context(), 'main', base)).toMatchObject({
      ok: true,
      orders: [],
    })
    expect(execute('', context(), 'main', `${base}🔥`)).toMatchObject({
      issue: {editor: 'base'},
      ok: false,
    })
  })

  it('should give a source location for syntax errors and forbidden global access', () => {
    expect(execute('cast(', context(), 'main')).toMatchObject({issue: {line: 1}, ok: false})
    expect(execute('globalThis.fetch("https://example.com")', context(), 'main')).toMatchObject({
      issue: {line: 1},
      ok: false,
    })
  })

  it('should include newlines in the limit and count a unicode character once', () => {
    expect(execute(`//${'🔥'.repeat(398)}`, context(), 'main')).toMatchObject({ok: true})
    expect(execute(`//${'🔥'.repeat(399)}`, context(), 'main')).toMatchObject({ok: false})
  })
})

describe('tactic data properties', () => {
  it('should let empty battle lists fall through to a fallback order', () => {
    const script =
      "const spirit = battle.summons('self')[0]; " +
      "if (spirit) cast('consume', spirit.id); else magic.bolt('fire')"
    expect(execute(script, context(), 'main')).toMatchObject({
      ok: true,
      orders: [{id: 'fire-bolt'}],
    })
    expect(
      execute('if (battle.incomingProjectiles()[0]) magic.quickGuard()', context(), 'react'),
    ).toMatchObject({ok: true, orders: []})
  })

  it('should keep blocked properties and inherited values inaccessible', () => {
    expect(execute('const value = battle.self().constructor', context(), 'main')).toMatchObject({
      ok: false,
    })
    expect(
      execute('if (battle.self().toString === undefined) magic.bolt("fire")', context(), 'main'),
    ).toMatchObject({ok: true, orders: [{id: 'fire-bolt'}]})
  })
})

it.each([
  ["'unit-' + 1", 'unit-1'],
  ["1 + '-unit'", '1-unit'],
  ["'spell-' + true", 'spell-true'],
  ["false + '-spell'", 'false-spell'],
  ["'target-' + null", 'target-null'],
  ["undefined + '-target'", 'undefined-target'],
])('should concatenate mixed scalars %s', (expression, target) => {
  expect(execute(`cast('consume', ${expression})`, context(), 'followUp')).toMatchObject({
    ok: true,
    orders: [{args: [target], id: 'consume'}],
  })
})

it.each(["'x'", '1'])('should reject concatenation beyond the string limit with %s', (tail) => {
  const part = 'x'.repeat(256)
  const words = Array.from({length: 16}, () => 'part').join('+')
  const script = `const part = '${part}'; const word = ${words}+${tail}`
  expect(execute(script, context(), 'main')).toMatchObject({
    issue: {message: expect.stringContaining('문자열 한도')},
    ok: false,
  })
})

it.each(['+[1, 2]', "'target-' + [1, 2]"])(
  'should reject implicit collection coercion with %s',
  (expression) => {
    expect(execute(`const value = ${expression}`, context(), 'main')).toMatchObject({
      issue: {message: expect.stringContaining('바꿀 수 없는')},
      ok: false,
    })
  },
)
