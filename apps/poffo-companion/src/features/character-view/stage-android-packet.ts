interface AndroidPacketBridge extends EventTarget {
  postMessage(packet: ArrayBuffer): void
}

declare global {
  var poffoPuppetPackets: AndroidPacketBridge | undefined
}

const FIELD_BYTES = 4
const HEADER_BYTES = 2 * FIELD_BYTES
let sequence = 0

/** Stages one startup packet for its owning surface. Older WebViews use the regular bridge. */
export const stageAndroidPacket = async (
  id: number,
  packet: ArrayBuffer,
  signal: AbortSignal,
): Promise<number | undefined> => {
  signal.throwIfAborted()
  const bridge = globalThis.poffoPuppetPackets
  if (bridge === undefined) {
    return undefined
  }
  sequence += 1
  const token = sequence
  const envelope = new ArrayBuffer(packet.byteLength + HEADER_BYTES)
  const header = new DataView(envelope)
  header.setInt32(0, id, true)
  header.setUint32(FIELD_BYTES, token, true)
  new Uint8Array(envelope, HEADER_BYTES).set(new Uint8Array(packet))

  return new Promise((resolve, reject) => {
    const clear = () => {
      bridge.removeEventListener('message', received)
      signal.removeEventListener('abort', aborted)
    }
    const aborted = () => {
      clear()
      reject(signal.reason)
    }
    const received = (event: Event) => {
      const reply = Reflect.get(event, 'data')
      if (reply === String(token) || reply === String(-token)) {
        clear()
        resolve(reply === String(token) ? token : undefined)
      }
    }
    bridge.addEventListener('message', received)
    signal.addEventListener('abort', aborted, {once: true})
    try {
      bridge.postMessage(envelope)
    } catch {
      clear()
      resolve(undefined)
    }
  })
}
