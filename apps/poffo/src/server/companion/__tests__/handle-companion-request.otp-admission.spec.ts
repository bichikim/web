/** @vitest-environment node */
import {expect, test, vi} from 'vitest'
import {handleCompanionRequest} from '../handle-companion-request'
import type {CompanionOptions, CompanionOtpDispatch, CompanionRateLimitCheck} from '../types'

const origin = 'https://poffo.example'
const email = 'member@example.test'
const token = 'a'.repeat(43)
const session = '__Secure-neon-auth.session_token=neon-session'
const admissionCookie = `__Host-poffo-code-admission=${token}`
const setup = () => {
  const expires = new Date('2040-01-01T00:00:00Z')
  const otpAdmission = {
    has: vi.fn(
      async (received: string, address: string) => received === token && address === email,
    ),
    issue: vi.fn(async () => ({expires, token})),
  }
  const fetch = vi.fn<typeof globalThis.fetch>(async (url) =>
    String(url).endsWith('/sign-in/email-otp')
      ? new Response(null, {headers: {'Set-Cookie': session}})
      : new Response(null),
  )
  const checkRateLimit = vi.fn<CompanionRateLimitCheck>(async () => ({allowed: true}))
  const otpDispatch = {
    cancel: vi.fn<CompanionOtpDispatch['cancel']>(async () => {}),
    claim: vi.fn<CompanionOtpDispatch['claim']>(async () => ({
      kind: 'queued',
      retryAfterSeconds: 27,
    })),
    finish: vi.fn<CompanionOtpDispatch['finish']>(async () => {}),
    stats: vi.fn<CompanionOtpDispatch['stats']>(async () => ({})),
  }
  const options: CompanionOptions = {
    checkRateLimit,
    clientAddress: '127.0.0.1',
    env: {
      CRON_SECRET: 'test-schedule',
      NEON_AUTH_BASE_URL: 'https://neon.example.test/auth',
      VERCEL_ENV: 'production',
    },
    fetch,
    otpAdmission,
    otpDispatch,
    rateLimit: async (...args) => (await checkRateLimit(...args)).allowed,
  }
  const post = (path: string, payload: object, cookie = '') =>
    handleCompanionRequest(
      new Request(`${origin}/api/v1/auth/${path}`, {
        body: JSON.stringify(payload),
        headers: {Cookie: cookie, Origin: origin},
        method: 'POST',
      }),
      options,
    )
  return {checkRateLimit, expires, fetch, options, otpAdmission, otpDispatch, post}
}

test('should return the queue wait and pass only matching prior verification to dispatch', async () => {
  const {fetch, otpAdmission, otpDispatch, post} = setup()
  const response = await post('code', {email})
  expect(response.status).toBe(429)
  expect(response.headers.get('Retry-After')).toBe('27')
  expect(await response.json()).toEqual({error: 'limit', reason: 'queued'})
  await post('code', {email: 'other@example.test'}, admissionCookie)
  await post('code', {email}, admissionCookie)
  expect(otpDispatch.claim.mock.calls.map(([entry]) => entry?.proven)).toEqual([false, false, true])
  expect(otpAdmission.has.mock.calls).toEqual([
    [token, 'other@example.test'],
    [token, email],
  ])
  expect(fetch).not.toHaveBeenCalled()
})

test('should run queued delivery only with the schedule credential', async () => {
  const {fetch, options, otpDispatch} = setup()
  otpDispatch.claim.mockResolvedValueOnce({email, id: '3', kind: 'dispatch', origin})
  otpDispatch.claim.mockResolvedValueOnce({kind: 'empty'})
  const run = (credential: string) =>
    handleCompanionRequest(
      new Request(`${origin}/api/v1/internal/otp-delivery`, {
        headers: {Authorization: `Bearer ${credential}`},
      }),
      options,
    )
  expect((await run('wrong')).status).toBe(401)
  expect(otpDispatch.claim).not.toHaveBeenCalled()
  expect(await (await run('test-schedule')).json()).toEqual({processed: 1})
  expect(otpDispatch.finish).toHaveBeenCalledExactlyOnceWith('3', true, 0)
  expect(fetch).toHaveBeenCalledExactlyOnceWith(
    'https://neon.example.test/auth/email-otp/send-verification-otp',
    expect.objectContaining({body: JSON.stringify({email, type: 'sign-in'})}),
  )
})

test.each([
  {expected: {error: 'limit'}, externalWorker: undefined, target: 'preview'},
  {expected: {error: 'limit', reason: 'queued'}, externalWorker: 'true', target: 'preview'},
  {expected: {error: 'limit', reason: 'queued'}, externalWorker: undefined, target: 'production'},
])(
  'should use a queue worker only when scheduled ($target, external $externalWorker)',
  async ({expected, externalWorker, target}) => {
    const {options, otpDispatch, post} = setup()
    options.env.VERCEL_ENV = target
    options.env.COMPANION_OTP_EXTERNAL_WORKER = externalWorker
    otpDispatch.claim.mockImplementation(async (entry) => ({
      kind: entry?.queueEnabled ? 'queued' : 'limit',
      retryAfterSeconds: 60,
    }))
    const response = await post('code', {email})
    expect(await response.json()).toEqual(expected)
  },
)

test('should keep the delivery lease when the mail provider response is lost', async () => {
  const {fetch, otpDispatch, post} = setup()
  otpDispatch.claim.mockResolvedValueOnce({email, id: '3', kind: 'dispatch', origin})
  fetch.mockRejectedValueOnce(new Error('Connection closed'))
  expect((await post('code', {email})).status).toBe(503)
  expect(otpDispatch.finish).not.toHaveBeenCalled()
})

test('should issue the device cookie only after OTP sign-in and clear only the session on sign-out', async () => {
  const {expires, fetch, options, otpAdmission, otpDispatch, post} = setup()
  fetch.mockResolvedValueOnce(new Response(null, {status: 400}))
  expect((await post('sign-in', {email, otp: '123456'})).status).toBe(401)
  expect(otpAdmission.issue).not.toHaveBeenCalled()
  expect(otpDispatch.cancel).not.toHaveBeenCalled()

  const accepted = await post('sign-in', {email: email.toUpperCase(), otp: '123456'})
  expect(accepted.status).toBe(204)
  expect(otpAdmission.issue).toHaveBeenCalledExactlyOnceWith(email)
  expect(otpDispatch.cancel).toHaveBeenCalledOnce()
  expect(accepted.headers.getSetCookie()).toEqual([
    `${session}; Path=/api/v1; Secure; HttpOnly; SameSite=Strict`,
    `${admissionCookie}; Path=/; Expires=${expires.toUTCString()}; Secure; HttpOnly; SameSite=Strict`,
  ])

  const signedOut = await post('sign-out', {}, `${session}; ${admissionCookie}`)
  expect(signedOut.headers.getSetCookie()).toEqual([
    '__Secure-neon-auth.session_token=; Path=/api/v1; Max-Age=0; Secure; HttpOnly; SameSite=Strict',
  ])
  const account = await handleCompanionRequest(
    new Request(`${origin}/api/v1/account`, {headers: {Cookie: admissionCookie}}),
    options,
  )
  expect(account.status).toBe(401)
})

test('should keep sign-in available when saving the optional device cookie fails', async () => {
  const {otpAdmission, post} = setup()
  otpAdmission.issue.mockRejectedValueOnce(new Error('storage unavailable'))

  const response = await post('sign-in', {email, otp: '123456'})
  expect(response.status).toBe(204)
  expect(response.headers.getSetCookie()).toEqual([
    `${session}; Path=/api/v1; Secure; HttpOnly; SameSite=Strict`,
  ])
})

test('should return the account verification wait without calling Neon Auth', async () => {
  const {checkRateLimit, fetch, post} = setup()
  checkRateLimit.mockResolvedValueOnce({allowed: true})
  checkRateLimit.mockResolvedValueOnce({allowed: false, retryAfterSeconds: 480})
  const response = await post('sign-in', {email, otp: '123456'})
  expect(response.status).toBe(429)
  expect(response.headers.get('Retry-After')).toBe('480')
  expect(checkRateLimit).toHaveBeenLastCalledWith(expect.stringContaining('auth:email:'), 5, 600)
  expect(fetch).not.toHaveBeenCalled()
})
