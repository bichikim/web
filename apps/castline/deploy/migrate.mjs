import {readFile} from 'node:fs/promises'
import postgres from 'postgres'

const connection = process.env.CASTLINE_DATABASE_URL
if (!connection) {
  throw new Error('Set CASTLINE_DATABASE_URL to a direct Postgres connection.')
}
const CONNECT_TIMEOUT_SECONDS = 10

// eslint-disable-next-line eslint-js/camelcase -- Postgres.js option name.
const database = postgres(connection, {connect_timeout: CONNECT_TIMEOUT_SECONDS, max: 1})
try {
  const migration = await readFile(new URL('./schema.sql', import.meta.url), 'utf8')
  await database.begin(async (transaction) => {
    await transaction`SELECT pg_advisory_xact_lock(hashtext('castline.schema'))`
    await transaction.unsafe(migration)
  })
} finally {
  await database.end()
}
