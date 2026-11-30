const SUCCESS = 0
const BAD_DESCRIPTOR = 8
const INVALID_ARGUMENT = 28
const NANOSECONDS_PER_MILLISECOND = 1_000_000
const POINTER_BYTES = 4

/**
 * @param {object} options WASI 호출에 필요한 호스트 의존성. 모두 호출자가 소유한다.
 * @param {() => WebAssembly.Memory | undefined} options.getMemory 호출할 때 연결된 메모리를 반환한다. 확장된 buffer를 보관하지 않는다.
 * @param {() => number} options.realtime 호출 시 Unix epoch 기준 시간을 밀리초로 반환한다.
 * @param {() => number} options.monotonic 호출 시 단조 증가 시간을 밀리초로 반환한다.
 * @param {(message: string) => void} options.stdout fd_write의 각 stdout 벡터를 순서대로 전달받는다. 예외는 호출자에게 전파된다.
 * @param {(message: string) => void} options.stderr fd_write의 각 stderr 벡터를 순서대로 전달받는다. 예외는 호출자에게 전파된다.
 */
export function createWasi({getMemory, realtime, monotonic, stdout, stderr}) {
  function view() {
    const memory = getMemory()
    if (!memory) {
      throw new Error('WASI 메모리가 연결되지 않았습니다.')
    }
    return new DataView(memory.buffer)
  }

  /** @param {number} clock @param {bigint} _precision @param {number} result */
  function clockTimeGet(clock, _precision, result) {
    if (clock !== 0 && clock !== 1) {
      return INVALID_ARGUMENT
    }
    const milliseconds = clock === 0 ? realtime() : monotonic()
    view().setBigUint64(
      result,
      BigInt(Math.floor(milliseconds * NANOSECONDS_PER_MILLISECOND)),
      true,
    )
    return SUCCESS
  }

  /** @param {number} descriptor @param {number} vectors @param {number} length @param {number} written */
  function writeDescriptor(descriptor, vectors, length, written) {
    if (descriptor !== 1 && descriptor !== 2) {
      return BAD_DESCRIPTOR
    }
    const data = view()
    const decoder = new TextDecoder()
    const vectorSize = 8
    let total = 0
    for (let index = 0; index < length; index += 1) {
      const vector = vectors + index * vectorSize
      const pointer = data.getUint32(vector, true)
      const size = data.getUint32(vector + POINTER_BYTES, true)
      const message = decoder.decode(new Uint8Array(data.buffer, pointer, size), {
        stream: index + 1 < length,
      })
      if (descriptor === 2) {
        stderr(message)
      } else {
        stdout(message)
      }
      total += size
    }
    data.setUint32(written, total, true)
    return SUCCESS
  }

  /** @param {number} count @param {number} size */
  function getEnvironmentSizes(count, size) {
    const data = view()
    data.setUint32(count, 0, true)
    data.setUint32(size, 0, true)
    return SUCCESS
  }

  return {
    clockTimeGet,
    closeDescriptor,
    exitProcess,
    getDescriptorStatus,
    getEnvironment,
    getEnvironmentSizes,
    seekDescriptor,
    writeDescriptor,
  }
}

function getEnvironment() {
  return SUCCESS
}

function closeDescriptor() {
  return BAD_DESCRIPTOR
}

function seekDescriptor() {
  return BAD_DESCRIPTOR
}

function getDescriptorStatus() {
  return BAD_DESCRIPTOR
}

/** @param {number} code */
function exitProcess(code) {
  throw new Error(`Wasm 실행이 종료됐습니다: ${code}`)
}
