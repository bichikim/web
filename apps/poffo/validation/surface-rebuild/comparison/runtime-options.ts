import type {PlayerRendererPreference, PlayerWorkerRuntime} from '@winter-love/puppet/player'

export interface ComparisonRuntime {
  readonly renderGeometryOnly: boolean
  readonly renderer: PlayerRendererPreference
  readonly workerRuntime: PlayerWorkerRuntime
}

/** Applies one requested runtime to every model; explicit baseline requests remain reproducible. */
export const runtimeOptions = (search: string): ComparisonRuntime => {
  const parameters = new URLSearchParams(search)
  const renderer = parameters.get('renderer') ?? 'auto'
  const workerRuntime = parameters.get('worker') ?? 'rust'
  const renderers: readonly PlayerRendererPreference[] = [
    'auto',
    'pixi',
    'pixi-webgl',
    'pixi-webgpu',
    'wgpu',
  ]
  const selected = renderers.find((candidate) => candidate === renderer)
  if (selected === undefined || (workerRuntime !== 'rust' && workerRuntime !== 'javascript')) {
    throw new Error('Unsupported comparison runtime')
  }
  return {renderer: selected, renderGeometryOnly: workerRuntime === 'rust', workerRuntime}
}
