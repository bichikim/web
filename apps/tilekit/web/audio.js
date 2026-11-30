const voices = new Map()
const buffers = new Map()
const loads = new Map()
const replacements = new Map()
const MAX_CACHED_CLIPS = 32
const MAX_CACHE_BYTES = 0x1000000
let cachedBytes = 0
let context
let enabled = false
let closed = false
let listener = [0, 0, 0, 0, 0, -1, 0, 1, 0]

function position(node, [x, y, z]) {
  node.positionX.value = x
  node.positionY.value = y
  node.positionZ.value = z
}

function updateListener() {
  if (!context) {
    return
  }
  const target = context.listener
  position(target, listener)
  const [, , , fx, fy, fz, ux, uy, uz] = listener
  target.forwardX.value = fx
  target.forwardY.value = fy
  target.forwardZ.value = fz
  target.upX.value = ux
  target.upY.value = uy
  target.upZ.value = uz
}

export async function setAudioEnabled(value) {
  if (closed) {
    throw new Error('종료된 엔진에서 소리를 켤 수 없습니다.')
  }
  if (!value) {
    enabled = false
    await context?.suspend()
    return
  }
  context ??= new AudioContext()
  updateListener()
  await context.resume()
  if (closed) {
    return
  }
  enabled = true
  for (const voice of voices.values()) {
    startVoice(voice)
  }
}

export function moveListener(...values) {
  listener = values
  updateListener()
}

function cacheBuffer(clip, buffer) {
  const bytes = buffer.length * buffer.numberOfChannels * Float32Array.BYTES_PER_ELEMENT
  if (bytes > MAX_CACHE_BYTES) {
    return
  }
  while (buffers.size >= MAX_CACHED_CLIPS || cachedBytes + bytes > MAX_CACHE_BYTES) {
    const [oldest, entry] = buffers.entries().next().value
    buffers.delete(oldest)
    cachedBytes -= entry.bytes
  }
  buffers.set(clip, {buffer, bytes})
  cachedBytes += bytes
}

function decodeClip(clip, signal) {
  const url = new URL(`assets/${clip}`, document.baseURI)
  return fetch(url, {mode: 'same-origin', redirect: 'error', signal})
    .then((response) => {
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`)
      }
      return response.arrayBuffer()
    })
    .then((bytes) => {
      signal.throwIfAborted()
      return context.decodeAudioData(bytes)
    })
}

function fetchClip(clip) {
  const controller = new AbortController()
  const load = {controller, users: 0}
  const {signal} = controller
  load.promise = decodeClip(clip, signal)
    .then((buffer) => {
      if (!signal.aborted) {
        cacheBuffer(clip, buffer)
      }
      return buffer
    })
    .finally(() => {
      if (loads.get(clip) === load) {
        loads.delete(clip)
      }
    })
  loads.set(clip, load)
  return load
}

export async function reloadClip(clip) {
  if (
    closed ||
    !context ||
    (!buffers.has(clip) && ![...voices.values()].some((voice) => voice.clip === clip))
  ) {
    return
  }
  replacements.get(clip)?.abort()
  const controller = new AbortController()
  replacements.set(clip, controller)
  try {
    const buffer = await decodeClip(clip, controller.signal)
    if (controller.signal.aborted || closed) {
      return
    }
    const previous = buffers.get(clip)
    if (previous) {
      cachedBytes -= previous.bytes
      buffers.delete(clip)
    }
    const load = loads.get(clip)
    loads.delete(clip)
    load?.controller.abort()
    cacheBuffer(clip, buffer)
    for (const voice of voices.values()) {
      if (voice.clip === clip && !voice.finished && !(voice.transient && voice.graph)) {
        stopVoice(voice)
        startVoice(voice)
      }
    }
  } catch (error) {
    if (!controller.signal.aborted) {
      throw error
    }
  } finally {
    if (replacements.get(clip) === controller) {
      replacements.delete(clip)
    }
  }
}

function requestClip(clip) {
  const cached = buffers.get(clip)
  if (cached) {
    buffers.delete(clip)
    buffers.set(clip, cached)
    return {promise: Promise.resolve(cached.buffer)}
  }
  const load = loads.get(clip) ?? fetchClip(clip)
  load.users += 1
  return {
    promise: load.promise,
    release() {
      load.users -= 1
      if (load.users === 0 && loads.get(clip) === load) {
        loads.delete(clip)
        load.controller.abort()
      }
    },
  }
}

function disconnect(voice) {
  const {graph} = voice
  if (!graph) {
    return
  }
  voice.graph = undefined
  graph.source.onended = null
  graph.source.disconnect()
  graph.gain.disconnect()
  graph.panner?.disconnect()
}

function stopVoice(voice) {
  const {request} = voice
  voice.request = undefined
  request?.release?.()
  const source = voice.graph?.source
  disconnect(voice)
  source?.stop()
}

function startVoice(voice) {
  if (!enabled || !voice.playing || voice.graph || voice.request || voice.finished) {
    return
  }
  const request = requestClip(voice.clip)
  voice.request = request
  request.promise
    .then((buffer) => {
      if (voice.request !== request || closed) {
        return
      }
      if (!enabled) {
        voice.request = undefined
        if (voice.transient) {
          voice.finished = true
        }
        return
      }
      const source = context.createBufferSource()
      const gain = context.createGain()
      const panner = voice.spatial ? context.createPanner() : undefined
      if (panner) {
        position(panner, voice.position)
        gain.connect(panner).connect(context.destination)
      } else {
        gain.connect(context.destination)
      }
      source.connect(gain)
      source.buffer = buffer
      source.loop = voice.loop
      gain.gain.value = voice.volume
      source.onended = () => {
        voice.finished = true
        disconnect(voice)
      }
      source.start()
      voice.graph = {gain, panner, source}
      voice.request = undefined
    })
    .catch((error) => {
      if (voice.request !== request || closed) {
        return
      }
      voice.request = undefined
      voice.finished = true
      globalThis.dispatchEvent(
        new ErrorEvent('tilekit-audio-error', {message: `${voice.clip} · ${error.message}`}),
      )
    })
}

// oxlint-disable-next-line eslint/max-params -- Wasm에서 사운드 설정을 한 번에 전달한다.
export function configureVoice(id, clip, playing, loop, volume, spatial, transient) {
  if (closed) {
    return
  }
  let voice = voices.get(id)
  if (!voice) {
    voice = {position: [0, 0, 0]}
    voices.set(id, voice)
  }
  if (
    voice.clip !== clip ||
    voice.playing !== playing ||
    voice.loop !== loop ||
    voice.spatial !== spatial
  ) {
    stopVoice(voice)
    voice.finished = false
  }
  Object.assign(voice, {clip, loop, playing, spatial, transient, volume})
  if (transient && !enabled) {
    voice.finished = true
  }
  if (voice.graph) {
    voice.graph.gain.gain.value = volume
  }
  startVoice(voice)
}

export function moveVoice(id, x, y, z) {
  const voice = voices.get(id)
  if (!voice) {
    return
  }
  voice.position = [x, y, z]
  if (voice.graph?.panner) {
    position(voice.graph.panner, voice.position)
  }
}

export function removeVoice(id) {
  const voice = voices.get(id)
  if (voice) {
    stopVoice(voice)
  }
  voices.delete(id)
}

export function voiceFinished(id) {
  return voices.get(id)?.finished ?? false
}

export function closeAudio() {
  if (closed) {
    return
  }
  closed = true
  enabled = false
  for (const id of voices.keys()) {
    removeVoice(id)
  }
  for (const replacement of replacements.values()) {
    replacement.abort()
  }
  replacements.clear()
  buffers.clear()
  cachedBytes = 0
  context?.close().catch(console.error)
}
