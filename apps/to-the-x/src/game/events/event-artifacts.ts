import {z} from 'zod'
import type {EventTask} from './player-context'
import {
  ARTIFACT_IDS,
  type ArtifactTarget,
  EVENT_ARTIFACTS,
  type EventPlace,
  type EventTrigger,
} from './artifact-catalog'

export {ARTIFACT_IDS, EVENT_ARTIFACTS, type EventTrigger, type EventPlace} from './artifact-catalog'
export const ownedArtifactsSchema = z
  .array(
    z.strictObject({
      available: z.boolean(),
      id: z.enum(ARTIFACT_IDS),
    }),
  )
  .max(ARTIFACT_IDS.length)
  .refine((items) => new Set(items.map((item) => item.id)).size === items.length)
export type OwnedArtifact = z.infer<typeof ownedArtifactsSchema>[number]
export const eventArtifactSchema = z.strictObject({
  effects: z.array(z.string().min(1)),
  id: z.enum(ARTIFACT_IDS),
  name: z.string().min(1),
})
export type EventArtifact = z.infer<typeof eventArtifactSchema>
export interface ArtifactSelection {
  readonly targets: readonly ArtifactTarget[]
  readonly owned: readonly OwnedArtifact[]
  readonly place: EventPlace
  readonly task: EventTask
  readonly trigger: EventTrigger
}
export const selectEventArtifacts = (input: ArtifactSelection): readonly EventArtifact[] =>
  EVENT_ARTIFACTS.flatMap((artifact) => {
    const usage = artifact.uses[input.trigger]
    if (
      usage === undefined ||
      !usage.places.includes(input.place) ||
      !usage.tasks.includes(input.task) ||
      !artifact.targets.some((target) => input.targets.includes(target)) ||
      !input.owned.some((owned) => owned.id === artifact.id && owned.available)
    ) {
      return []
    }
    return [{effects: [...usage.effects], id: artifact.id, name: artifact.name}]
  })
