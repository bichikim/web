/** @vitest-environment node */
import {describe, expect, it, vi} from 'vitest'
import {createWasi} from '../create-wasi.js'

function fixture() {
  const memory = new WebAssembly.Memory({initial: 1, maximum: 2})
  const getMemory = vi.fn(() => memory)
  const realtime = vi.fn(() => 1_700_000_000_123)
  const monotonic = vi.fn(() => 12.3456789)
  const stdout = vi.fn()
  const stderr = vi.fn()
  const wasi = createWasi({getMemory, monotonic, realtime, stderr, stdout})
  return {getMemory, memory, monotonic, realtime, stderr, stdout, wasi}
}

function vectors(memory: WebAssembly.Memory, messages: string[]) {
  const data = new DataView(memory.buffer)
  let offset = 1024
  messages.forEach((message, index) => {
    const bytes = new TextEncoder().encode(message)
    new Uint8Array(memory.buffer, offset, bytes.length).set(bytes)
    data.setUint32(index * 8, offset, true)
    data.setUint32(index * 8 + 4, bytes.length, true)
    offset += bytes.length
  })
}

describe('createWasi', () => {
  it('should write realtime nanoseconds in little endian using only the selected clock', () => {
    const {wasi, memory, realtime, monotonic} = fixture()
    expect(wasi.clockTimeGet(0, 0n, 3)).toBe(0)
    expect(new DataView(memory.buffer).getBigUint64(3, true)).toBe(1_700_000_000_123_000_064n)
    expect(realtime).toHaveBeenCalledOnce()
    expect(monotonic).not.toHaveBeenCalled()
  })

  it('should floor fractional monotonic nanoseconds and read the clock on each call', () => {
    const {wasi, memory, realtime, monotonic} = fixture()
    expect(wasi.clockTimeGet(1, 99n, 0)).toBe(0)
    expect(new DataView(memory.buffer).getBigUint64(0, true)).toBe(12_345_678n)
    monotonic.mockReturnValue(13)
    expect(wasi.clockTimeGet(1, 0n, 0)).toBe(0)
    expect(new DataView(memory.buffer).getBigUint64(0, true)).toBe(13_000_000n)
    expect(monotonic).toHaveBeenCalledTimes(2)
    expect(realtime).not.toHaveBeenCalled()
  })

  it('should reject unsupported clocks without reading clocks or memory', () => {
    const {wasi, getMemory, realtime, monotonic} = fixture()
    expect(wasi.clockTimeGet(2, 0n, 0)).toBe(28)
    expect(getMemory).not.toHaveBeenCalled()
    expect(realtime).not.toHaveBeenCalled()
    expect(monotonic).not.toHaveBeenCalled()
  })

  it('should preserve vector order and count UTF-8 bytes for stdout', () => {
    const {wasi, memory, stdout, stderr} = fixture()
    vectors(memory, ['한글', 'ok\n'])
    expect(wasi.writeDescriptor(1, 0, 2, 64)).toBe(0)
    expect(stdout.mock.calls).toEqual([['한글'], ['ok\n']])
    expect(stderr).not.toHaveBeenCalled()
    expect(new DataView(memory.buffer).getUint32(64, true)).toBe(9)
  })

  it('should preserve a UTF-8 code point split across vectors of one write', () => {
    const {wasi, memory, stdout} = fixture()
    const data = new DataView(memory.buffer)
    const bytes = new TextEncoder().encode('한글')
    new Uint8Array(memory.buffer, 1024, bytes.length).set(bytes)
    data.setUint32(0, 1024, true)
    data.setUint32(4, 2, true)
    data.setUint32(8, 1026, true)
    data.setUint32(12, bytes.length - 2, true)
    expect(wasi.writeDescriptor(1, 0, 2, 64)).toBe(0)
    expect(stdout.mock.calls.map(([message]) => message).join('')).toBe('한글')
    expect(data.getUint32(64, true)).toBe(bytes.length)
  })

  it('should route stderr separately and write zero for empty vectors', () => {
    const {wasi, memory, stdout, stderr} = fixture()
    vectors(memory, ['error'])
    expect(wasi.writeDescriptor(2, 0, 1, 64)).toBe(0)
    expect(stderr).toHaveBeenCalledWith('error')
    expect(stdout).not.toHaveBeenCalled()
    expect(wasi.writeDescriptor(2, 0, 0, 64)).toBe(0)
    expect(new DataView(memory.buffer).getUint32(64, true)).toBe(0)
  })

  it('should reject invalid descriptors before accessing memory or output', () => {
    const {wasi, getMemory, stdout, stderr} = fixture()
    expect(wasi.writeDescriptor(0, -1, 1, -1)).toBe(8)
    expect(wasi.closeDescriptor()).toBe(8)
    expect(wasi.seekDescriptor()).toBe(8)
    expect(wasi.getDescriptorStatus()).toBe(8)
    expect(getMemory).not.toHaveBeenCalled()
    expect(stdout).not.toHaveBeenCalled()
    expect(stderr).not.toHaveBeenCalled()
  })

  it('should expose an empty environment without requiring memory for environ_get', () => {
    const {wasi, memory} = fixture()
    new Uint8Array(memory.buffer).fill(255, 0, 8)
    expect(wasi.getEnvironmentSizes(0, 4)).toBe(0)
    expect([...new Uint8Array(memory.buffer, 0, 8)]).toEqual(Array(8).fill(0))
    expect(wasi.getEnvironment()).toBe(0)
  })

  it('should report an unconnected memory only when an operation requires it', () => {
    const options = fixture()
    const wasi = createWasi({...options, getMemory: () => undefined})
    expect(() => wasi.clockTimeGet(1, 0n, 0)).toThrow('WASI 메모리가 연결되지 않았습니다.')
    expect(() => wasi.writeDescriptor(1, 0, 0, 0)).toThrow('WASI 메모리가 연결되지 않았습니다.')
    expect(() => wasi.getEnvironmentSizes(0, 4)).toThrow('WASI 메모리가 연결되지 않았습니다.')
    expect(wasi.getEnvironment()).toBe(0)
    expect(wasi.clockTimeGet(3, 0n, 0)).toBe(28)
    expect(wasi.writeDescriptor(3, 0, 1, 0)).toBe(8)
  })

  it('should preserve out-of-bounds clock and environment exceptions', () => {
    const {wasi, memory} = fixture()
    const end = memory.buffer.byteLength
    expect(() => wasi.clockTimeGet(1, 0n, end - 7)).toThrow(RangeError)
    expect(() => wasi.getEnvironmentSizes(end - 3, 0)).toThrow(RangeError)
    expect(() => wasi.getEnvironmentSizes(0, end - 3)).toThrow(RangeError)
  })

  it('should preserve out-of-bounds vector, payload and written-pointer exceptions', () => {
    const {wasi, memory} = fixture()
    const end = memory.buffer.byteLength
    expect(() => wasi.writeDescriptor(1, end - 7, 1, 64)).toThrow(RangeError)
    new DataView(memory.buffer).setUint32(0, end, true)
    new DataView(memory.buffer).setUint32(4, 1, true)
    expect(() => wasi.writeDescriptor(1, 0, 1, 64)).toThrow(RangeError)
    expect(() => wasi.writeDescriptor(1, 0, 0, end - 3)).toThrow(RangeError)
  })

  it('should keep already-written vectors and leave the written count unchanged on a later failure', () => {
    const {wasi, memory, stdout} = fixture()
    vectors(memory, ['first', 'second'])
    const data = new DataView(memory.buffer)
    data.setUint32(8, memory.buffer.byteLength, true)
    data.setUint32(64, 123, true)
    expect(() => wasi.writeDescriptor(1, 0, 2, 64)).toThrow(RangeError)
    expect(stdout.mock.calls).toEqual([['first']])
    expect(data.getUint32(64, true)).toBe(123)
  })

  it('should obtain the new buffer after memory growth detaches the old buffer', () => {
    const {wasi, memory, stdout} = fixture()
    wasi.clockTimeGet(1, 0n, 0)
    const old = memory.buffer
    expect(memory.grow(1)).toBe(1)
    expect(old.byteLength).toBe(0)
    expect(wasi.clockTimeGet(1, 0n, 65_536)).toBe(0)
    expect(new DataView(memory.buffer).getBigUint64(65_536, true)).toBe(12_345_678n)
    vectors(memory, ['grown'])
    expect(wasi.writeDescriptor(1, 0, 1, 65_544)).toBe(0)
    expect(new DataView(memory.buffer).getUint32(65_544, true)).toBe(5)
    expect(stdout).toHaveBeenCalledWith('grown')
  })

  it('should keep memory usable after growth exceeds its maximum', () => {
    const {wasi, memory, stdout} = fixture()
    const old = memory.buffer
    expect(() => memory.grow(2)).toThrow(RangeError)
    expect(memory.buffer).toBe(old)
    expect(wasi.clockTimeGet(1, 0n, 0)).toBe(0)
    vectors(memory, ['still works'])
    expect(wasi.writeDescriptor(1, 0, 1, 64)).toBe(0)
    expect(stdout).toHaveBeenCalledWith('still works')
  })

  it('should keep separate instances independent and resolve replaced memory per call', () => {
    const first = fixture()
    const second = fixture()
    first.wasi.clockTimeGet(1, 0n, 0)
    expect(new DataView(second.memory.buffer).getBigUint64(0, true)).toBe(0n)
    first.getMemory.mockReturnValue(second.memory)
    first.wasi.clockTimeGet(1, 0n, 8)
    expect(new DataView(second.memory.buffer).getBigUint64(8, true)).toBe(12_345_678n)
    expect(new DataView(first.memory.buffer).getBigUint64(8, true)).toBe(0n)
  })

  it('should propagate output failures without marking bytes written', () => {
    const {wasi, memory, stdout} = fixture()
    vectors(memory, ['fail'])
    stdout.mockImplementation(() => {
      throw new Error('output failed')
    })
    expect(() => wasi.writeDescriptor(1, 0, 1, 64)).toThrow('output failed')
    expect(new DataView(memory.buffer).getUint32(64, true)).toBe(0)
  })

  it('should bound vector traversal by memory and recover after exceeding that boundary', () => {
    const {wasi, memory, stdout} = fixture()
    for (const count of [1, 16, 1024, 8192]) {
      stdout.mockClear()
      expect(wasi.writeDescriptor(1, 0, count, 0)).toBe(0)
      expect(stdout).toHaveBeenCalledTimes(count)
    }
    stdout.mockClear()
    new DataView(memory.buffer).setUint32(0, 123, true)
    expect(() => wasi.writeDescriptor(1, 0, 8193, 0)).toThrow(RangeError)
    expect(stdout).toHaveBeenCalledTimes(8192)
    expect(new DataView(memory.buffer).getUint32(0, true)).toBe(123)
    expect(wasi.getEnvironmentSizes(0, 4)).toBe(0)
    expect(wasi.writeDescriptor(1, 0, 1, 0)).toBe(0)
  })

  it('should propagate clock failures before accessing memory and allow the next call', () => {
    const {wasi, memory, realtime, getMemory} = fixture()
    const failure = new Error('clock unavailable')
    realtime.mockImplementationOnce(() => {
      throw failure
    })
    expect(() => wasi.clockTimeGet(0, 0n, 0)).toThrow(failure)
    expect(getMemory).not.toHaveBeenCalled()
    expect(new DataView(memory.buffer).getBigUint64(0, true)).toBe(0n)
    expect(wasi.clockTimeGet(0, 0n, 0)).toBe(0)
  })

  it('should propagate memory-provider failures without output and allow the next call', () => {
    const {wasi, memory, getMemory, stdout} = fixture()
    const failure = new Error('memory unavailable')
    getMemory.mockImplementationOnce(() => {
      throw failure
    })
    expect(() => wasi.writeDescriptor(1, 0, 0, 64)).toThrow(failure)
    expect(stdout).not.toHaveBeenCalled()
    expect(new DataView(memory.buffer).getUint32(64, true)).toBe(0)
    expect(wasi.writeDescriptor(1, 0, 0, 64)).toBe(0)
  })

  it('should preserve the process-exit error', () => {
    expect(() => fixture().wasi.exitProcess(7)).toThrow('Wasm 실행이 종료됐습니다: 7')
  })
})
