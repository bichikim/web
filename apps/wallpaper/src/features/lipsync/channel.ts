import type {LipSyncPose} from '@winter-love/poffo-player/lipsync/types'
import {
  createLipSyncFrame,
  isLipSyncFrame,
  LIP_SYNC_EVENT,
  type LipSyncFrame,
  sendLocalLipSync,
  subscribeLocalLipSync,
} from '@winter-love/poffo-player/lipsync/channel'
import {isTauri} from '@tauri-apps/api/core'
import {emitTo, listen} from '@tauri-apps/api/event'
import {getCurrentWindow} from '@tauri-apps/api/window'
import type {LipSyncShape} from '@winter-love/poffo-player/lipsync/settings'

export type {LipSyncFrame} from '@winter-love/poffo-player/lipsync/channel'

/** Keeps one destination ordered without delaying other destinations. */
const createNativeDelivery = (label: string) => {
  let pending: LipSyncFrame | null = null
  let sending = false
  const drain = async () => {
    sending = true
    try {
      while (pending !== null) {
        const frame = pending
        pending = null
        // oxlint-disable-next-line no-await-in-loop -- Each destination preserves its own closing pose.
        await emitTo(label, LIP_SYNC_EVENT, frame).catch((cause: unknown) =>
          console.error('Poffo lip sync delivery failed', cause),
        )
      }
    } finally {
      sending = false
    }
  }
  return (frame: LipSyncFrame) => {
    pending = frame
    if (!sending) {
      drain().catch((cause: unknown) => console.error('Poffo lip sync delivery failed', cause))
    }
  }
}

/** Delivers local poses immediately; remote destinations independently coalesce pending frames. */
export const createLipSyncPublisher = (widgetId: string) => {
  const targets = [`poffo-widget-${widgetId}`, 'manager']
  const native = isTauri()
  const local = native ? getCurrentWindow().label : undefined
  const deliver = native ? targets.filter((label) => label !== local).map(createNativeDelivery) : []
  return (
    source: LipSyncFrame['source'],
    level: number,
    shape?: LipSyncShape | null,
    pose?: LipSyncPose,
  ) => {
    const frame = createLipSyncFrame(widgetId, {level, pose, shape, source})
    if (!native || (local !== undefined && targets.includes(local))) {
      sendLocalLipSync(frame)
    }
    deliver.forEach((send) => send(frame))
  }
}

/** Subscribes only to validated frames for one widget. */
export const subscribeLipSync = async (
  widgetId: string,
  receive: (frame: LipSyncFrame) => void,
): Promise<() => void> => {
  const accept = (value: unknown) => {
    if (isLipSyncFrame(value) && value.widgetId === widgetId) {
      receive(value)
    }
  }
  const stopLocal = subscribeLocalLipSync(widgetId, receive)
  try {
    const stopNative = isTauri()
      ? await listen<unknown>(LIP_SYNC_EVENT, ({payload}) => accept(payload))
      : undefined
    return () => {
      stopLocal()
      stopNative?.()
    }
  } catch (cause) {
    stopLocal()
    throw cause
  }
}
