import {type RandomActionSettings, randomActionSettingsSchema} from './random-actions'
import {type SemanticBinding, semanticBindingsSchema} from './semantics'
import {z} from 'zod'
import {DEFAULT_POFFO_VOICE, type PoffoVoice, poffoVoiceSchema} from './voice'
import {
  DEFAULT_POFFO_LIPSYNC,
  type LipSyncSource,
  type PoffoLipSync,
  poffoLipSyncSchema,
} from '@winter-love/poffo-player/lipsync/settings'
import {type AgentStateBindings, agentStateBindingsSchema} from './agent-state'
import {backgroundWebsiteUrlSchema} from '../model'
import type {
  PoffoTracking,
  PoffoTrackingBindings,
  PoffoTrackingOptions,
  PoffoTrackingProfiles,
} from '@winter-love/poffo-player/tracking/settings'
import {type PoffoConversation, poffoConversationSchema} from './conversation'
import {type PoffoTouch, poffoTouchSchema} from '@winter-love/poffo-player/touch/settings'

export interface WebsiteVisit {
  readonly url: string
  readonly visitedAt: number
}
export interface RememberedWebsite {
  readonly monitorId: string
  readonly url: string
}
export interface PoffoWidget {
  readonly id: string
  readonly assetId: string
  readonly x: number | null
  readonly y: number | null
  readonly size?: WidgetSize
  readonly tracking?: PoffoTracking
  readonly trackingBindings?: PoffoTrackingBindings
  /** Applied builtin tracking-default revision; omission identifies an unmigrated widget. */
  readonly trackingBindingsVersion?: number
  readonly trackingOptions?: PoffoTrackingOptions
  /** Separate calibration and rig connections for each tracking input. */
  readonly trackingProfiles?: PoffoTrackingProfiles
  readonly speech?: PoffoSpeech
  readonly motionId?: string | null
}
export const poffoMotionSchema = z.string().min(1).nullish()
export interface PoffoSpeechPosition {
  readonly anchor?: 'top' | 'bottom'
  readonly x: number
  readonly y: number
}
export interface PoffoSpeech extends PoffoSpeechPosition {
  readonly touch?: PoffoTouch
  /** Last applied builtin touch-default revision; omission identifies an unmigrated widget. */
  readonly touchBindingsVersion?: number
  readonly conversation?: PoffoConversation
  readonly randomActions?: RandomActionSettings
  readonly semanticBindings?: readonly SemanticBinding[]
  /** Last applied builtin action-default revision; omission identifies an unmigrated widget. */
  readonly semanticBindingsVersion?: number
  readonly agentBindings?: AgentStateBindings
  /** Last applied builtin state-default revision; omission identifies an existing unmigrated widget. */
  readonly agentBindingsVersion?: number
  readonly lipsync?: PoffoLipSync
  readonly wrap?: boolean
  /** Displays the character conversation; omission keeps it visible. */
  readonly showCharacter?: boolean
  /** Displays Codex chat notifications; omission keeps them visible. */
  readonly showCodex?: boolean
  readonly voice?: PoffoVoice
  readonly enabled: boolean
}
export const DEFAULT_POFFO_SPEECH: PoffoSpeech = {
  enabled: true,
  lipsync: DEFAULT_POFFO_LIPSYNC,
  voice: DEFAULT_POFFO_VOICE,
  x: 0.9,
  y: 0.05,
}
export const speechLipSyncSource = (speech: PoffoSpeech): LipSyncSource | undefined =>
  speech.enabled ? speech.lipsync?.source : undefined
export const POFFO_SPEECH_BOUNDS = {maxX: 2, maxY: 1.5, minX: -1, minY: -0.5}
export const poffoSpeechSchema = z.object({
  agentBindings: agentStateBindingsSchema.optional(),
  agentBindingsVersion: z.number().int().positive().optional(),
  anchor: z.enum(['top', 'bottom']).optional(),
  conversation: poffoConversationSchema.optional(),
  enabled: z.boolean(),
  lipsync: poffoLipSyncSchema.optional(),
  randomActions: randomActionSettingsSchema.optional(),
  semanticBindings: semanticBindingsSchema.optional(),
  semanticBindingsVersion: z.number().int().positive().optional(),
  showCharacter: z.boolean().optional(),
  showCodex: z.boolean().optional(),
  touch: poffoTouchSchema.optional(),
  touchBindingsVersion: z.number().int().positive().optional(),
  voice: poffoVoiceSchema.optional(),
  wrap: z.boolean().optional(),
  x: z.number().finite().min(POFFO_SPEECH_BOUNDS.minX).max(POFFO_SPEECH_BOUNDS.maxX),
  y: z.number().finite().min(POFFO_SPEECH_BOUNDS.minY).max(POFFO_SPEECH_BOUNDS.maxY),
})
export interface WidgetSize {
  readonly width: number
  readonly height: number
}
export interface WidgetPosition {
  readonly x: number
  readonly y: number
}
export interface VisitWebsiteOptions extends WebsiteVisit {
  readonly monitorId: string
}
export interface WallpaperLibrary {
  readonly history: readonly WebsiteVisit[]
  readonly websites: readonly RememberedWebsite[]
  readonly widgets: readonly PoffoWidget[]
}

export const MINIMUM_WIDGET_SIZE: WidgetSize = {height: 210, width: 160}
export const MAXIMUM_WIDGET_EDGE = 4096

export const websiteVisitSchema = z.object({
  monitorId: z.string().min(1),
  url: backgroundWebsiteUrlSchema.transform((url) => new URL(url).href),
  visitedAt: z.number().finite().nonnegative(),
})
export const widgetPositionSchema = z.object({x: z.number().finite(), y: z.number().finite()})
export const widgetSizeSchema = z.object({
  height: z.number().finite().min(MINIMUM_WIDGET_SIZE.height).max(MAXIMUM_WIDGET_EDGE),
  width: z.number().finite().min(MINIMUM_WIDGET_SIZE.width).max(MAXIMUM_WIDGET_EDGE),
})
