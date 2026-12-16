import type {PreparedPuppetDocument} from '@winter-love/puppet/player'

const MAXIMUM_EDGE = 384
const RGBA_CHANNELS = 4
const ALPHA_CHANNEL = 3

const captureMask = (frame: HTMLCanvasElement) => {
  const mask = document.createElement('canvas')
  mask.width = frame.width
  mask.height = frame.height
  const context = mask.getContext('2d')
  if (context === null) {
    return
  }
  context.drawImage(frame, 0, 0)
  const {data} = context.getImageData(0, 0, mask.width, mask.height)
  if (!data.some((value, index) => index % RGBA_CHANNELS === ALPHA_CHANNEL && value > 0)) {
    return
  }
  context.globalCompositeOperation = 'source-in'
  context.fillRect(0, 0, mask.width, mask.height)
  return new Promise<Blob | null>((resolve) => {
    mask.toBlob(resolve, 'image/png')
  })
}

export const renderCharacterSilhouette = async (model: PreparedPuppetDocument) => {
  const {createPlayer} = await import('@winter-love/puppet/player')
  const {height, width} = model.layout ?? model.viewport
  const scale = Math.min(1, MAXIMUM_EDGE / Math.max(height, width))
  const frame = document.createElement('canvas')
  const target = document.createElement('div')
  target.className =
    'invisible pointer-events-none fixed left-0 top-0 overflow-hidden [width:var(--mask-w)] [height:var(--mask-h)]'
  target.style.setProperty('--mask-w', `${Math.max(1, Math.round(width * scale))}px`)
  target.style.setProperty('--mask-h', `${Math.max(1, Math.round(height * scale))}px`)
  target.append(frame)
  document.body.append(target)
  let output: Promise<Blob | null> | undefined
  try {
    const player = await createPlayer({
      canvas: frame,
      document: model,
      onAfterRender() {
        output ??= captureMask(frame)
      },
      renderer: 'pixi-webgl',
      resizeTo: target,
      resolution: 1,
    })
    player.destroy()
    return (await output) ?? undefined
  } finally {
    target.remove()
  }
}
