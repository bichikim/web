/** @vitest-environment node */
import {expect, test, vi} from 'vitest'
import {handleCompanionRequest} from '../handle-companion-request'
import type {CompanionOptions, CompanionRateLimitCheck} from '../types'

const origin = 'https://poffo.example'
const email = 'member@example.test'
const token = 'a'.repeat(43)
const session = '__Secure-neon-auth.session_token=neon-session'
const admissionCookie = `__Host-poffo-code-admission=${token}`
const globalKey = 'auth:send:global:hour'

const setup = (initialCount = 0) => {
  let count = initialCount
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
  const checkRateLimit = vi.fn<CompanionRateLimitCheck>(async (key, limit) => {
    if (key !== globalKey) {
      return {allowed: true}
    }
    if (count >= limit) {
      return {allowed: false, retryAfterSeconds: 27}
    }
    count += 1
    return {allowed: true}
  })
  const options: CompanionOptions = {
    checkRateLimit,
    clientAddress: '127.0.0.1',
    env: {NEON_AUTH_BASE_URL: 'https://neon.example.test/auth'},
    fetch,
    otpAdmission,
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
  return {checkRateLimit, expires, fetch, options, otpAdmission, post}
}

test('should admit ordinary OTP requests through 120 and reserve later slots for verified devices', async () => {
  const {checkRateLimit, fetch, otpAdmission, post} = setup(119)
  const request = {email}
  expect((await post('code', request)).status).toBe(204)
  expect(otpAdmission.has).not.toHaveBeenCalled()

  const publicLimit = await post('code', request)
  expect(publicLimit.status).toBe(429)
  expect(publicLimit.headers.get('Retry-After')).toBe('27')
  expect((await post('code', {email: 'other@example.test'}, admissionCookie)).status).toBe(429)
  expect((await post('code', request, admissionCookie)).status).toBe(204)

  expect(checkRateLimit).toHaveBeenCalledWith(globalKey, 120, 3600)
  expect(checkRateLimit).toHaveBeenCalledWith(globalKey, 150, 3600)
  expect(otpAdmission.has.mock.calls).toEqual([
    [token, 'other@example.test'],
    [token, email],
  ])
  expect(fetch).toHaveBeenCalledTimes(2)
  expect(new Headers(fetch.mock.calls[1]?.[1]?.headers).get('Cookie')).toBeNull()
})

test('should enforce the shared 150-request ceiling even for a verified device', async () => {
  const {fetch, post} = setup(149)
  expect((await post('code', {email}, admissionCookie)).status).toBe(204)
  const full = await post('code', {email}, admissionCookie)
  expect(full.status).toBe(429)
  expect(full.headers.get('Retry-After')).toBe('27')
  expect(fetch).toHaveBeenCalledOnce()
})

test('should issue the device cookie only after OTP sign-in and clear only the session on sign-out', async () => {
  const {expires, fetch, options, otpAdmission, post} = setup()
  fetch.mockResolvedValueOnce(new Response(null, {status: 400}))
  expect((await post('sign-in', {email, otp: '123456'})).status).toBe(401)
  expect(otpAdmission.issue).not.toHaveBeenCalled()

  const accepted = await post('sign-in', {email: email.toUpperCase(), otp: '123456'})
  expect(accepted.status).toBe(204)
  expect(otpAdmission.issue).toHaveBeenCalledExactlyOnceWith(email)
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
