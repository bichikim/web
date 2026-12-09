import {PGlite} from '@electric-sql/pglite'
import {readFile} from 'node:fs/promises'
import {expect, it} from 'vitest'

it('should preserve saved moments and accept the longest configured generation model ID', async () => {
  const database = new PGlite()
  try {
    await database.exec(
      await readFile(
        new URL('../../../../../drizzle/0000_sudden_klaw.sql', import.meta.url),
        'utf8',
      ),
    )
    await database.exec(`
      insert into feed_channels (description, language, slug, title)
      values ('Fixture', 'ko', 'history-fixture', 'History');
    `)
    const insertMoment = (stableKey: string, model: string) =>
      database.query(
        `insert into historical_moments
           (channel_id, content_html, event_day, event_month, event_year, generation_model,
            stable_key, summary, title)
         select id, '', 3, 4, 1990, $2, $1, '', ''
         from feed_channels where slug = 'history-fixture'`,
        [stableKey, model],
      )

    const model = 'provider/'.padEnd(256, 'a')
    await insertMoment('existing', 'previous-model')
    await expect(insertMoment('new', model)).rejects.toMatchObject({code: '22001'})
    await database.exec(
      await readFile(
        new URL('../../../../../drizzle/0030_history_generation_model.sql', import.meta.url),
        'utf8',
      ),
    )
    await insertMoment('new', model)
    const result = await database.query(
      'select stable_key, generation_model from historical_moments order by stable_key',
    )
    expect(result.rows).toEqual([
      {generation_model: 'previous-model', stable_key: 'existing'},
      {generation_model: model, stable_key: 'new'},
    ])
  } finally {
    await database.close()
  }
})
