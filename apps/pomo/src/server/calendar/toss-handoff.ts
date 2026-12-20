import {z} from 'zod'
import {env} from 'src/env'
import {CALENDAR_PROVIDERS} from 'src/features/calendar/types'
import {noStoreText} from 'src/server/http/response'
import {readTossCalendarStateTarget, type TossCalendarTarget} from './oauth-state'
import {createCalendarVault} from './token-vault'

const MAXIMUM_PROVIDER_CODE_LENGTH = 1024
const handoffSchema = z.strictObject({
  code: z.string().min(1).max(MAXIMUM_PROVIDER_CODE_LENGTH),
  provider: z.enum(CALENDAR_PROVIDERS),
  state: z.string().refine((state) => readTossCalendarStateTarget(state) !== undefined),
})
type TossCalendarHandoff = z.infer<typeof handoffSchema>

const getHandoffVault = () => {
  const encryptionKey = env.POMO_CALENDAR_TOKEN_ENCRYPTION_KEY
  if (encryptionKey === undefined) {
    throw new TypeError('POMO_CALENDAR_TOKEN_ENCRYPTION_KEY is not set')
  }
  return createCalendarVault(encryptionKey, handoffSchema)
}

export const readTossCalendarHandoff = (ticket: string): TossCalendarHandoff | null => {
  const vault = getHandoffVault()
  try {
    return vault.open(ticket)
  } catch {
    return null
  }
}

/** Returns consent to the app without rendering the provider code or writing a connection. */
export const createTossCalendarHandoffResponse = (
  target: TossCalendarTarget,
  handoff: TossCalendarHandoff,
): Response => {
  const ticket = getHandoffVault().seal(handoff)
  const url = new URL(`${target.kind === 'toss' ? 'intoss' : 'intoss-private'}://pomo-app/account`)
  if (target.kind === 'toss-private') {
    url.searchParams.set('_deploymentId', target.deploymentId)
  }
  url.searchParams.set('queryParams', JSON.stringify({calendarHandoff: ticket}))
  const href = url.href.replaceAll('&', '&amp;')
  return noStoreText(
    `<!doctype html>
<html lang="ko">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>캘린더 연결</title>
<main><h1>캘린더 연결</h1><a href="${href}">토스로 돌아가 연결 완료</a></main>
</html>`,
    {
      headers: {
        'Content-Security-Policy': "default-src 'none'; base-uri 'none'; frame-ancestors 'none'",
        'Content-Type': 'text/html; charset=utf-8',
        'Referrer-Policy': 'no-referrer',
      },
    },
  )
}
