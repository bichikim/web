export function startRecording({mode, settings}) {
  globalThis.clipDone = undefined
  globalThis.clipError = undefined
  // eslint-disable-next-line unicorn/consistent-function-scoping -- This helper runs in the Page realm.
  function traceFrame(frame) {
    return Object.fromEntries(
      Object.entries(frame).filter(
        ([id]) =>
          id.startsWith('Param') ||
          /^(?:face-|body-|arm-|mouth-|puffed-|jaw-|cloth-|breath$)/u.test(id),
      ),
    )
  }
  async function recordClip() {
    const api = globalThis.rebuild
    api.stop()
    await api.setView(mode)
    await api.setPhysics(mode === 'sleeve')
    document.getElementById('guides').checked = false
    await api.render({})
    api.entries.forEach((entry) => entry.player.resetPhysics())
    const canvas = document.querySelector('#comparison')
    const context = canvas.getContext('2d')
    const stream = canvas.captureStream(0)
    const [track] = stream.getVideoTracks()
    const mimeType = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8'].find((type) =>
      MediaRecorder.isTypeSupported(type),
    )
    const recorder = new MediaRecorder(stream, {mimeType})
    const chunks = []
    const samples = []
    let origin
    let lastHash = -1
    let resolveEncoded
    let resolveFrames
    let rejectFrames
    const encoded = new Promise((resolve) => {
      resolveEncoded = resolve
    })
    const frameDone = new Promise((resolve, reject) => {
      resolveFrames = resolve
      rejectFrames = reject
    })
    recorder.addEventListener('dataavailable', (event) => {
      if (event.data.size) {
        chunks.push(event.data)
      }
    })
    function finishEncoding() {
      const reader = new FileReader()
      reader.addEventListener('load', () => resolveEncoded(reader.result), {once: true})
      reader.readAsDataURL(new Blob(chunks, {type: mimeType}))
    }
    recorder.addEventListener('stop', finishEncoding, {once: true})
    function pixelHash() {
      let hash = 0
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data
      for (let index = 0; index < pixels.length; index += settings.hashStride) {
        hash = (hash * settings.hashBase + pixels[index]) % settings.hashModulus
      }
      return hash
    }
    async function step(now) {
      try {
        origin ??= now
        const elapsed = (now - origin) / settings.milliseconds
        const wave = Math.sin((elapsed * Math.PI * 2) / settings.period)
        const values =
          elapsed >= settings.active
            ? {}
            : mode === 'face'
              ? {
                  'face-x': settings.headX * wave,
                  'face-y': settings.headY * Math.cos((elapsed * Math.PI * 2) / settings.period),
                  'face-z': settings.headZ * Math.sin((elapsed * Math.PI) / settings.period),
                  'jaw-open': (wave + 1) / 2,
                  'mouth-offset-x': wave,
                  'mouth-open':
                    (Math.sin((elapsed * Math.PI * 2 * settings.mouthHarmonic) / settings.period) +
                      1) /
                    2,
                  'mouth-shrug': (1 - wave) / 2,
                  'puffed-cheeks': (wave + 1) / 2,
                }
              : {
                  'arm-left-shoulder': settings.arm * wave,
                  'arm-right-elbow': -settings.arm * wave,
                  'body-x': settings.bodyX * wave,
                  'body-y': settings.bodyY * Math.cos((elapsed * Math.PI * 2) / settings.period),
                  breath: (wave + 1) / 2,
                }
        const frame = await api.render(values, false)
        let hash
        if (elapsed - lastHash >= settings.hashSeconds) {
          lastHash = elapsed
          hash = pixelHash()
        }
        samples.push({
          actual: frame.values.map(traceFrame),
          elapsed,
          frames: frame.frames,
          hash,
          input: values,
        })
        track.requestFrame()
        if (elapsed >= settings.active + settings.settle) {
          resolveFrames()
        } else {
          requestAnimationFrame(step)
        }
      } catch (error) {
        rejectFrames(error)
      }
    }
    recorder.start()
    requestAnimationFrame(step)
    try {
      await frameDone
    } finally {
      recorder.stop()
      stream.getTracks().forEach((item) => item.stop())
    }
    const data = await encoded
    globalThis.clipDone = {
      data,
      files: api.entries.map((entry) => ({label: entry.label, sha256: entry.fileSha256})),
      mimeType,
      mode,
      samples,
    }
  }
  globalThis.clipTask = recordClip().catch((error) => {
    globalThis.clipError = String(error)
  })
  return {started: mode}
}
