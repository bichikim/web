import {z} from 'zod'

const workspaceChangeSchema = z.object({
  baseline: z.boolean(),
  paths: z.array(z.string()).nullable(),
  status: z.boolean(),
  tree: z.boolean(),
})

export const workspaceUpdateSchema = workspaceChangeSchema.extend({
  revision: z.number().int().nonnegative(),
})

export type WorkspaceChange = z.infer<typeof workspaceChangeSchema>
export type WorkspaceUpdate = z.infer<typeof workspaceUpdateSchema>

export const allWorkspaceChanges: WorkspaceChange = {
  baseline: true,
  paths: null,
  status: true,
  tree: true,
}
