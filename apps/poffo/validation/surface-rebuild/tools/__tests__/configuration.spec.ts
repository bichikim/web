import {describe, expect, it} from 'vitest'
import {configureRun} from '../configuration.mjs'

describe('configureRun', () => {
  it('should share explicit browser and artifact inputs across every tool', () => {
    const config = configureRun([
      'measure',
      '--space',
      '20',
      '--page',
      'p2',
      '--output',
      '/tmp/poffo-run',
      '--baseline',
      '/tmp/poffo-baseline',
    ])
    expect(config).toMatchObject({
      action: 'measure',
      baseline: '/tmp/poffo-baseline',
      output: '/tmp/poffo-run',
      page: 'p2',
      space: 20,
    })
    expect(config.root.endsWith('/validation/surface-rebuild')).toBe(true)
    expect(config.cases).toBe(`${config.root}/captures.json`)
  })
  it('should reject missing browser ownership and unknown operations', () => {
    expect(() => configureRun(['measure', '--output', '/tmp/poffo-run'])).toThrow('--space')
    expect(() => configureRun(['typo', '--output', '/tmp/poffo-run'])).toThrow('action')
  })
  it('should reject outputs that overlap baseline evidence or model inputs', () => {
    expect(() =>
      configureRun([
        'compare',
        '--output',
        '/tmp/poffo-evidence/new',
        '--baseline',
        '/tmp/poffo-evidence',
      ]),
    ).toThrow('overlap')
    expect(() =>
      configureRun([
        'compare',
        '--output',
        '/tmp/poffo-evidence',
        '--baseline',
        '/tmp/poffo-evidence/old',
      ]),
    ).toThrow('overlap')
    expect(() =>
      configureRun(['compare', '--output', 'apps/poffo/validation/surface-rebuild/output']),
    ).toThrow('model')
  })
})
