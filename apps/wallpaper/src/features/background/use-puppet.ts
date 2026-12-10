import {createMemo} from 'solid-js'
import {isTauri} from '@tauri-apps/api/core'
import type {CreatePlayerOptions, Player} from '@winter-love/puppet/player'
import {
  type BrowserPresentation,
  type BrowserPresentationContext,
  type PlayerInputs,
  type PuppetControls,
  usePoffoPlayer,
  type UsePoffoPlayerProps,
} from '@winter-love/poffo-player'
import {subscribeLipSync} from '../lipsync/channel'
import {useDesktopTracking} from '../tracking/use-desktop-tracking'
import {useAgentState} from '../agent-state/use-agent-state'
import {modelActions} from '../semantics/model-actions'
import {useSemanticActions} from '../semantics/use-semantic-actions'
import type {PoffoAgentControls} from './types'

interface UsePuppetProps extends UsePoffoPlayerProps, PoffoAgentControls {
  readonly nativeSurface?: boolean | undefined
}

const openNativePlayer = async (
  options: CreatePlayerOptions,
  enabled: boolean | undefined,
  signal: AbortSignal,
): Promise<Player | null | undefined> => {
  if (enabled !== true || !isTauri() || !/^(?:Mac|Win)/u.test(navigator.platform)) {
    return undefined
  }
  try {
    const {createNativeWidgetBackend} = await import('../native-widget')
    const backend = await createNativeWidgetBackend()
    if (backend !== undefined && !signal.aborted) {
      const {createNativePlayer} = await import('@winter-love/puppet/native')
      if (!signal.aborted) {
        return await createNativePlayer({...options, nativeBackend: backend})
      }
    }
  } catch (cause) {
    console.warn('Native widget initialization failed; using the browser renderer.', cause)
    return null
  }
  return undefined
}

const selectBrowserPresentation = (
  {canvas, nativeFailed, retrying}: BrowserPresentationContext,
  nativeSurface: boolean | undefined,
): BrowserPresentation => {
  if (!isTauri() || !('webkit' in globalThis)) {
    return {gpuPresentation: 'auto', renderer: 'wgpu'}
  }
  const direct =
    nativeSurface === true &&
    !nativeFailed &&
    !retrying &&
    typeof canvas.transferControlToOffscreen === 'function'
  return {
    // Avoid round-tripping deformed meshes through the WebKit GPU process at widget cadence.
    ...(nativeSurface === true && navigator.platform.startsWith('Mac')
      ? {geometryEvaluation: 'cpu'}
      : {}),
    gpuPresentation: direct ? 'worker-canvas' : 'animation-frame',
    renderer: 'wgpu',
  }
}

const useAgentInputs = (inputs: PlayerInputs, props: UsePuppetProps) => {
  const actions = createMemo(() => {
    const document = inputs.document()
    return document === null ? [] : modelActions(document)
  })
  const agent = useAgentState({
    actions,
    bindings: () => props.agentBindings?.(),
    contentEnabled: () => props.semanticBindings?.()?.some((binding) => binding.enabled) ?? false,
    parameters: inputs.parameters,
    player: inputs.player,
    widgetId: () => props.lipsyncId?.(),
  })
  useSemanticActions({
    actions,
    bindings: () => props.semanticBindings?.(),
    player: inputs.player,
    reservedParameters: agent.reservedParameters,
    widgetId: () => props.lipsyncId?.(),
  })
}

export const usePuppet = (props: UsePuppetProps): PuppetControls => {
  const trackingInput = useDesktopTracking({
    cameraSurface: props.cameraSurface,
    localFace: props.localFace,
    mode: () => props.tracking?.() ?? 'off',
    onError: props.onError,
  })
  return usePoffoPlayer({
    ...props,
    connectAdditionalInputs: (inputs) => useAgentInputs(inputs, props),
    desktopWidget: props.nativeSurface === true && isTauri(),
    ...(props.nativeSurface === true ? {maximumFrameRate: 30} : {}),
    openNativePlayer: (options, signal) => openNativePlayer(options, props.nativeSurface, signal),
    selectBrowserPresentation: (context) => selectBrowserPresentation(context, props.nativeSurface),
    subscribeLipSync,
    trackingInput,
  })
}
