import {neon} from '@neondatabase/serverless'
import {z} from 'zod'
import {cloudCompactionPolicy} from '../../companion/compaction-policy.js'
import {companionModel, modelPriority} from '../../companion/model-settings.js'
import type {CompanionModelStore} from './types.js'

const QUERY_TIMEOUT = 4000
const storedPriority = companionModel
  .extend({fallback: z.array(companionModel)})
  .transform(({fallback, model, provider}) => [{model, provider}, ...fallback])
  .pipe(modelPriority)
const storedConfiguration = z.object({
  compaction: cloudCompactionPolicy.nullable(),
  priority: storedPriority.nullable(),
})
const queryOptions = (signal: AbortSignal) => ({
  fetchOptions: {signal: AbortSignal.any([signal, AbortSignal.timeout(QUERY_TIMEOUT)])},
})

export const createPostgresModelStore = (url: string): CompanionModelStore => {
  const sql = neon(url)
  return {
    async read(signal) {
      const [row] = await sql.query(
        `SELECT
          (SELECT jsonb_build_object('provider', provider, 'model', model, 'fallback', fallback_models)
            FROM companion_model_settings WHERE singleton) AS priority,
          (SELECT jsonb_build_object(
            'method', method, CASE WHEN method = 'tokens' THEN 'percent' ELSE 'turns' END, threshold)
            FROM companion_compaction_settings WHERE singleton) AS compaction`,
        [],
        queryOptions(signal),
      )
      return storedConfiguration.parse(row)
    },
    async save(priority, signal) {
      const options = queryOptions(signal)
      if (priority === null) {
        await sql.query('DELETE FROM companion_model_settings WHERE singleton', [], options)
        return
      }
      const [primary, ...fallbacks] = priority
      if (primary === undefined) {
        throw new Error('A model priority list needs a primary model')
      }
      await sql.query(
        `INSERT INTO companion_model_settings (singleton, provider, model, fallback_models)
        VALUES (TRUE, $1, $2, $3::jsonb)
        ON CONFLICT (singleton) DO UPDATE
        SET provider = EXCLUDED.provider, model = EXCLUDED.model, fallback_models = EXCLUDED.fallback_models`,
        [primary.provider, primary.model, JSON.stringify(fallbacks)],
        options,
      )
    },
    async saveCompaction(policy, signal) {
      const options = queryOptions(signal)
      if (policy === null) {
        await sql.query('DELETE FROM companion_compaction_settings WHERE singleton', [], options)
        return
      }
      const threshold = policy.method === 'tokens' ? policy.percent : policy.turns
      await sql.query(
        `INSERT INTO companion_compaction_settings (singleton, method, threshold) VALUES (TRUE, $1, $2)
        ON CONFLICT (singleton) DO UPDATE SET method = EXCLUDED.method, threshold = EXCLUDED.threshold`,
        [policy.method, threshold],
        options,
      )
    },
  }
}
