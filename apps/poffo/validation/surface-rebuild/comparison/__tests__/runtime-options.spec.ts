import {expect, test} from 'vitest'
import {runtimeOptions} from '../runtime-options'

test('should use the accelerated runtime without changing unrelated playback inputs', () => {
  expect(runtimeOptions('?physics&play')).toEqual({
    renderer: 'auto',
    renderGeometryOnly: true,
    workerRuntime: 'rust',
  })
})

test('should retain an explicit JavaScript and WebGL comparison baseline', () => {
  expect(runtimeOptions('?renderer=pixi-webgl&worker=javascript')).toEqual({
    renderer: 'pixi-webgl',
    renderGeometryOnly: false,
    workerRuntime: 'javascript',
  })
})

test.each(['renderer=unknown', 'renderer=', 'worker=unknown', 'worker='])(
  'should reject unsupported runtime requests instead of silently changing the comparison: %s',
  (search) => {
    expect(() => runtimeOptions(search)).toThrow('Unsupported comparison runtime')
  },
)
