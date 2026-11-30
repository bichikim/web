import {Buffer} from 'node:buffer'
import {z} from 'zod'
import {HTTP, json, readJson} from './http.js'
import type {CompanionEnvironment, CompanionOptions} from './types.js'

const AUTH_RATE_LIMIT = 5
const OTP_RESEND_SECONDS = 60
const OTP_HOUR_SECONDS = 3600
const OTP_RECIPIENT_HOURLY_LIMIT = 5
const OTP_CLIENT_HOURLY_LIMIT = 15
const OTP_GLOBAL_HOURLY_LIMIT = 150
const AUTH_TIMEOUT = 12_000
const AUTH_INPUT_BYTES = 4096
const SESSION_BYTES = 16_384
const SESSION_CLIENT_RATE_LIMIT = 60
const SESSION_GLOBAL_RATE_LIMIT = 600
const MAXIMUM_EMAIL_LENGTH = 254
const COOKIE_NAME = '__Secure-neon-auth.session_token'
const emailSchema = z
  .email()
  .max(MAXIMUM_EMAIL_LENGTH)
  .transform((address) => address.toLowerCase())
const emailInput = z.object({email: emailSchema})
const signInInput = emailInput.extend({otp: z.string().regex(/^\d{6}$/u)})
const identity = z.object({
  session: z.object({userId: z.string().min(1)}),
  user: z.object({emailVerified: z.literal(true), id: z.string().min(1)}),
})

const findSessionCookie = (value: string): string | undefined =>
  value
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${COOKIE_NAME}=`) && part.length > COOKIE_NAME.length + 1)

const sessionCookie = (request: Request): string | undefined =>
  findSessionCookie(request.headers.get('Cookie') ?? '')

const allowSessionForward = async ({
  clientAddress,
  rateLimit,
}: CompanionOptions): Promise<boolean> =>
  (await rateLimit(`auth:session:ip:${clientAddress}`, SESSION_CLIENT_RATE_LIMIT)) &&
  rateLimit('auth:session:global', SESSION_GLOBAL_RATE_LIMIT)

const forwardAuth = async (
  request: Request,
  env: CompanionEnvironment,
  path: string,
  payload?: Record<string, string>,
): Promise<Response> => {
  const {origin} = new URL(request.url)
  const authUrl = new URL(env.NEON_AUTH_BASE_URL ?? '')
  if (
    authUrl.protocol !== 'https:' ||
    authUrl.username ||
    authUrl.password ||
    authUrl.search ||
    authUrl.hash
  ) {
    throw new Error('Invalid companion auth URL')
  }
  const headers = new Headers({Origin: origin, 'X-Neon-Auth-Middleware': 'true'})
  const cookie = sessionCookie(request)
  if (cookie !== undefined) {
    headers.set('Cookie', cookie)
  }
  if (payload !== undefined) {
    headers.set('Content-Type', 'application/json')
  }
  return fetch(authUrl.href.replace(/\/$/u, '') + path, {
    body: payload === undefined ? undefined : JSON.stringify(payload),
    headers,
    method: payload === undefined ? 'GET' : 'POST',
    redirect: 'manual',
    signal: AbortSignal.any([request.signal, AbortSignal.timeout(AUTH_TIMEOUT)]),
  })
}

export const requireAccount = async (
  request: Request,
  options: CompanionOptions,
): Promise<string | Response> => {
  if (sessionCookie(request) === undefined) {
    return json({error: 'login'}, HTTP.UNAUTHORIZED)
  }
  if (!(await allowSessionForward(options))) {
    return json({error: 'limit'}, HTTP.TOO_MANY_REQUESTS)
  }
  const response = await forwardAuth(request, options.env, '/get-session?disableCookieCache=true')
  if (!response.ok) {
    await response.body?.cancel()
    return response.status === HTTP.UNAUTHORIZED
      ? json({error: 'login'}, HTTP.UNAUTHORIZED)
      : json({error: 'unavailable'}, HTTP.SERVICE_UNAVAILABLE)
  }
  const session = identity.safeParse(await readJson(response, SESSION_BYTES))
  if (!session.success || session.data.user.id !== session.data.session.userId) {
    return json({error: 'login'}, HTTP.UNAUTHORIZED)
  }
  return session.data.user.id
}

const recipientDigest = async (email: string): Promise<string> => {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(email))
  return Buffer.from(digest).toString('hex')
}

const deliveryMailbox = (email: string): string => {
  const separator = email.lastIndexOf('@')
  const domain = email.slice(separator + 1)
  if (domain !== 'gmail.com' && domain !== 'googlemail.com') {
    return email
  }
  const localPart = email.slice(0, separator).replace(/\+.*/u, '').replaceAll('.', '')
  return `${localPart}@gmail.com`
}

const allowCodeDelivery = async (options: CompanionOptions, email: string): Promise<boolean> => {
  const {clientAddress, rateLimit} = options
  const allowedClient =
    (await rateLimit(`auth:send:ip:${clientAddress}`, AUTH_RATE_LIMIT)) &&
    (await rateLimit(
      `auth:send:ip:hour:${clientAddress}`,
      OTP_CLIENT_HOURLY_LIMIT,
      OTP_HOUR_SECONDS,
    ))
  if (!allowedClient) {
    return false
  }
  const recipient = await recipientDigest(deliveryMailbox(email))
  return (
    (await rateLimit(`auth:send:cooldown:${recipient}`, 1, OTP_RESEND_SECONDS)) &&
    (await rateLimit(
      `auth:send:hour:${recipient}`,
      OTP_RECIPIENT_HOURLY_LIMIT,
      OTP_HOUR_SECONDS,
    )) &&
    rateLimit('auth:send:global:hour', OTP_GLOBAL_HOURLY_LIMIT, OTP_HOUR_SECONDS)
  )
}

const allowCodeVerification = async (
  options: CompanionOptions,
  email: string,
): Promise<boolean> => {
  const recipient = await recipientDigest(email)
  const [address, account] = await Promise.all([
    options.rateLimit(`auth:ip:${options.clientAddress}`, AUTH_RATE_LIMIT),
    options.rateLimit(`auth:email:${recipient}`, AUTH_RATE_LIMIT),
  ])
  return address && account
}

const authError = (status: number, verifying: boolean): Response => {
  if (status === HTTP.TOO_MANY_REQUESTS) {
    return json({error: 'limit'}, HTTP.TOO_MANY_REQUESTS)
  }
  return verifying && status >= HTTP.BAD_REQUEST && status < HTTP.SERVER_ERROR
    ? json({error: 'code'}, HTTP.UNAUTHORIZED)
    : json({error: 'unavailable'}, HTTP.SERVICE_UNAVAILABLE)
}

export const requestCode = async (
  request: Request,
  options: CompanionOptions,
): Promise<Response> => {
  const input = emailInput.safeParse(await readJson(request, AUTH_INPUT_BYTES))
  if (!input.success) {
    return json({error: 'invalid_request'}, HTTP.BAD_REQUEST)
  }
  if (!(await allowCodeDelivery(options, input.data.email))) {
    return json({error: 'limit'}, HTTP.TOO_MANY_REQUESTS)
  }
  const response = await forwardAuth(request, options.env, '/email-otp/send-verification-otp', {
    ...input.data,
    type: 'sign-in',
  })
  await response.body?.cancel()
  return response.ok ? json(null, HTTP.NO_CONTENT) : authError(response.status, false)
}

export const signIn = async (request: Request, options: CompanionOptions): Promise<Response> => {
  const input = signInInput.safeParse(await readJson(request, AUTH_INPUT_BYTES))
  if (!input.success) {
    return json({error: 'invalid_request'}, HTTP.BAD_REQUEST)
  }
  if (!(await allowCodeVerification(options, input.data.email))) {
    return json({error: 'limit'}, HTTP.TOO_MANY_REQUESTS)
  }
  const response = await forwardAuth(request, options.env, '/sign-in/email-otp', input.data)
  await response.body?.cancel()
  if (!response.ok) {
    return authError(response.status, true)
  }
  const session = response.headers
    .getSetCookie()
    .map(findSessionCookie)
    .find((value) => value !== undefined)
  if (session === undefined) {
    return json({error: 'unavailable'}, HTTP.SERVICE_UNAVAILABLE)
  }
  const result = json(null, HTTP.NO_CONTENT)
  result.headers.set('Set-Cookie', `${session}; Path=/api/v1; Secure; HttpOnly; SameSite=Strict`)
  return result
}

const clearSessionCookie = (): Response => {
  const result = json(null, HTTP.NO_CONTENT)
  result.headers.set(
    'Set-Cookie',
    `${COOKIE_NAME}=; Path=/api/v1; Max-Age=0; Secure; HttpOnly; SameSite=Strict`,
  )
  return result
}

export const signOut = async (request: Request, options: CompanionOptions): Promise<Response> => {
  if (sessionCookie(request) === undefined) {
    return clearSessionCookie()
  }
  if (!(await allowSessionForward(options))) {
    return json({error: 'limit'}, HTTP.TOO_MANY_REQUESTS)
  }
  const response = await forwardAuth(request, options.env, '/sign-out', {})
  await response.body?.cancel()
  return response.ok || response.status === HTTP.UNAUTHORIZED
    ? clearSessionCookie()
    : authError(response.status, false)
}
