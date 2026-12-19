import {Buffer} from 'node:buffer'
import {z} from 'zod'
import {HTTP, json, readJson} from './http.js'
import type {
  CompanionOptions,
  CompanionOtpDispatch,
  CompanionRateLimitCheck,
  OtpDispatchDecision,
} from './types.js'

const AUTH_RATE_LIMIT = 5
const OTP_RESEND_SECONDS = 60
const OTP_HOUR_SECONDS = 3600
const MILLISECONDS_PER_SECOND = 1000
const OTP_CLIENT_HOURLY_LIMIT = 15
const OTP_VERIFICATION_WINDOW_SECONDS = 600
const AUTH_TIMEOUT = 12_000
const AUTH_INPUT_BYTES = 4096
const SESSION_BYTES = 16_384
const SESSION_CLIENT_RATE_LIMIT = 60
const SESSION_GLOBAL_RATE_LIMIT = 600
const SESSION_UNKNOWN_RATE_LIMIT = 120
const MAXIMUM_EMAIL_LENGTH = 254
const COOKIE_NAME = '__Secure-neon-auth.session_token'
const OTP_ADMISSION_COOKIE = '__Host-poffo-code-admission'
const otpAdmissionToken = /^[A-Za-z0-9_-]{43}$/u
const emailSchema = z
  .email()
  .max(MAXIMUM_EMAIL_LENGTH)
  .transform((address) => address.toLowerCase())
const emailInput = z.object({email: emailSchema})
const signInInput = emailInput.extend({otp: z.string().regex(/^\d{6}$/u)})
const identity = z.object({
  session: z.object({userId: z.string().min(1)}),
  user: z.object({
    email: emailSchema.optional().catch(undefined),
    emailVerified: z.literal(true),
    id: z.string().min(1),
    role: z
      .union([z.string(), z.array(z.string())])
      .optional()
      .catch(undefined),
  }),
})

interface VerifiedAccount {
  readonly admin: boolean
  readonly email: string | undefined
  readonly id: string
}

const findCookie = (value: string, name: string): string | undefined =>
  value
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`) && part.length > name.length + 1)

const findSessionCookie = (value: string) => findCookie(value, COOKIE_NAME)

const sessionCookie = (request: Request): string | undefined =>
  findSessionCookie(request.headers.get('Cookie') ?? '')

const allowSessionForward = async (
  cookie: string,
  {clientAddress, rateLimit, sessionAdmission}: CompanionOptions,
) => {
  if (!sessionAdmission) {
    return {
      allowed:
        (await rateLimit(`auth:session:ip:${clientAddress}`, SESSION_CLIENT_RATE_LIMIT)) &&
        (await rateLimit('auth:session:global', SESSION_GLOBAL_RATE_LIMIT)),
      known: false,
    }
  }
  const known = await sessionAdmission.has(cookie)
  const pool = known ? 'verified' : 'unknown'
  const allowed =
    (await rateLimit(`auth:session:${pool}:ip:${clientAddress}`, SESSION_CLIENT_RATE_LIMIT)) &&
    (await rateLimit(
      `auth:session:${pool}:global`,
      known ? SESSION_GLOBAL_RATE_LIMIT - SESSION_UNKNOWN_RATE_LIMIT : SESSION_UNKNOWN_RATE_LIMIT,
    ))
  return {allowed, known}
}

const rememberSession = (cookie: string, {sessionAdmission}: CompanionOptions) =>
  sessionAdmission?.remember(cookie).catch(() => console.warn('companion_session_admission_failed'))

const forwardAuth = async (
  request: Request,
  {env, fetch: requestFetch = fetch}: Pick<CompanionOptions, 'env' | 'fetch'>,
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
  return requestFetch(authUrl.href.replace(/\/$/u, '') + path, {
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
): Promise<VerifiedAccount | Response> => {
  const cookie = sessionCookie(request)
  if (cookie === undefined) {
    return json({error: 'login'}, HTTP.UNAUTHORIZED)
  }
  const {allowed, known} = await allowSessionForward(cookie, options)
  if (!allowed) {
    return json({error: 'limit'}, HTTP.TOO_MANY_REQUESTS)
  }
  const response = await forwardAuth(request, options, '/get-session?disableCookieCache=true')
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
  if (!known) {
    await rememberSession(cookie, options)
  }
  const {email, id, role} = session.data.user
  const roles = typeof role === 'string' ? role.split(',').map((value) => value.trim()) : role
  return {admin: roles?.includes('admin') ?? false, email, id}
}

export const requireAdmin = async (request: Request, options: CompanionOptions) => {
  const account = await requireAccount(request, options)
  if (account instanceof Response) {
    return account
  }
  const {admin, email, id} = account
  return admin && email !== undefined ? {email, id} : json({error: 'forbidden'}, HTTP.FORBIDDEN)
}

const userSearch = z.object({
  users: z.array(z.object({email: emailSchema, emailVerified: z.boolean(), id: z.string().min(1)})),
})

export const findVerifiedCompanionUser = async (
  request: Request,
  options: CompanionOptions,
  email: string,
) => {
  const query = new URLSearchParams({
    filterField: 'email',
    filterOperator: 'eq',
    filterValue: email,
    limit: '1',
  })
  const response = await forwardAuth(request, options, `/admin/list-users?${query}`)
  if (!response.ok) {
    await response.body?.cancel()
    return json({error: 'unavailable'}, HTTP.SERVICE_UNAVAILABLE)
  }
  const result = userSearch.safeParse(await readJson(response, SESSION_BYTES))
  if (!result.success) {
    return json({error: 'unavailable'}, HTTP.SERVICE_UNAVAILABLE)
  }
  return (
    result.data.users.find((user) => user.emailVerified && user.email === email) ??
    json({error: 'not_found'}, HTTP.NOT_FOUND)
  )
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

const codeRateLimit = (
  retryAfter: string | undefined,
  reason?: 'recent_code' | 'delivery_pending' | 'queued',
): Response => {
  const response = json(
    reason === undefined ? {error: 'limit'} : {error: 'limit', reason},
    HTTP.TOO_MANY_REQUESTS,
  )
  if (retryAfter !== undefined) {
    response.headers.set('Retry-After', retryAfter)
  }
  return response
}

const codeDeliveryLimit = ({checkRateLimit, rateLimit}: CompanionOptions) => {
  const check: CompanionRateLimitCheck =
    checkRateLimit ?? (async (...args) => ({allowed: await rateLimit(...args)}))
  return async (key: string, limit: number, windowSeconds?: number) => {
    const result = await check(key, limit, windowSeconds)
    const wait = result.retryAfterSeconds
    return result.allowed ? undefined : codeRateLimit(wait === undefined ? undefined : String(wait))
  }
}

const hasOtpAdmission = async (request: Request, email: string, options: CompanionOptions) => {
  const cookie = findCookie(request.headers.get('Cookie') ?? '', OTP_ADMISSION_COOKIE)
  const token = cookie?.slice(OTP_ADMISSION_COOKIE.length + 1)
  return token !== undefined && otpAdmissionToken.test(token)
    ? options.otpAdmission?.has(token, email).catch(() => false)
    : false
}

const issueOtpAdmission = async (email: string, options: CompanionOptions) => {
  const admission = await options.otpAdmission?.issue(email).catch(() => {
    console.warn('companion_otp_admission_issue_failed')
    return undefined
  })
  if (admission !== undefined) {
    const expires = admission.expires.toUTCString()
    return `${OTP_ADMISSION_COOKIE}=${admission.token}; Path=/; Expires=${expires}; Secure; HttpOnly; SameSite=Strict`
  }
}

const allowCodeVerification = async (
  options: CompanionOptions,
  email: string,
): Promise<Response | undefined> => {
  const blocked = codeDeliveryLimit(options)
  const source = await blocked(`auth:ip:${options.clientAddress}`, AUTH_RATE_LIMIT)
  if (source !== undefined) {
    return source
  }
  const recipient = await recipientDigest(email)
  return blocked(`auth:email:${recipient}`, AUTH_RATE_LIMIT, OTP_VERIFICATION_WINDOW_SECONDS)
}

const authError = (status: number, verifying: boolean): Response => {
  if (status === HTTP.TOO_MANY_REQUESTS) {
    return json({error: 'limit'}, HTTP.TOO_MANY_REQUESTS)
  }
  return verifying && status >= HTTP.BAD_REQUEST && status < HTTP.SERVER_ERROR
    ? json({error: 'code'}, HTTP.UNAUTHORIZED)
    : json({error: 'unavailable'}, HTTP.SERVICE_UNAVAILABLE)
}

const deliverCode = async (
  request: Request,
  options: CompanionOptions,
  email: string,
): Promise<Response> => {
  const response = await forwardAuth(request, options, '/email-otp/send-verification-otp', {
    email,
    type: 'sign-in',
  })
  await response.body?.cancel()
  if (response.status === HTTP.TOO_MANY_REQUESTS) {
    return codeRateLimit(response.headers.get('Retry-After') ?? undefined)
  }
  return response.ok ? json(null, HTTP.NO_CONTENT) : authError(response.status, false)
}

export const sendClaimedCode = async (
  claim: Extract<OtpDispatchDecision, {kind: 'dispatch'}>,
  options: CompanionOptions,
  dispatch: CompanionOtpDispatch,
  signal: AbortSignal,
): Promise<Response> => {
  // If the connection fails after dispatch, keep the mailbox lease until it expires.
  const response = await deliverCode(new Request(claim.origin, {signal}), options, claim.email)
  let retryAfter = 0
  if (response.status === HTTP.TOO_MANY_REQUESTS) {
    const header = response.headers.get('Retry-After') ?? ''
    const delay = /^\d+$/u.test(header)
      ? Number(header)
      : Math.ceil((Date.parse(header) - Date.now()) / MILLISECONDS_PER_SECOND)
    retryAfter =
      Number.isSafeInteger(delay) && delay > 0
        ? Math.min(OTP_HOUR_SECONDS, delay)
        : OTP_RESEND_SECONDS
  }
  await dispatch
    .finish(claim.id, response.status === HTTP.NO_CONTENT, retryAfter)
    .catch(() => console.warn('companion_otp_dispatch_finish_failed'))
  return response
}

const requestQueuedCode = async (
  request: Request,
  options: CompanionOptions,
  dispatch: CompanionOtpDispatch,
  email: string,
): Promise<Response> => {
  const {env} = options
  const claim = await dispatch.claim({
    address: await recipientDigest(email),
    clientAddress: options.clientAddress,
    email,
    mailbox: await recipientDigest(deliveryMailbox(email)),
    origin: new URL(request.url).origin,
    proven: (await hasOtpAdmission(request, email, options)) === true,
    queueEnabled:
      Boolean(env.CRON_SECRET?.trim()) &&
      (env.VERCEL_ENV === 'production' || env.COMPANION_OTP_EXTERNAL_WORKER === 'true'),
  })
  if (claim.kind === 'dispatch') {
    return sendClaimedCode(claim, options, dispatch, request.signal)
  }
  if (claim.kind === 'empty') {
    return codeRateLimit(String(OTP_RESEND_SECONDS))
  }
  return codeRateLimit(
    String(claim.retryAfterSeconds),
    claim.kind === 'limit' ? undefined : claim.kind,
  )
}

export const requestCode = async (
  request: Request,
  options: CompanionOptions,
): Promise<Response> => {
  const input = emailInput.safeParse(await readJson(request, AUTH_INPUT_BYTES))
  if (!input.success) {
    return json({error: 'invalid_request'}, HTTP.BAD_REQUEST)
  }
  const {email} = input.data
  const {clientAddress} = options
  const blocked = codeDeliveryLimit(options)
  const clientBlock =
    (await blocked(`auth:send:ip:${clientAddress}`, AUTH_RATE_LIMIT)) ??
    (await blocked(`auth:send:ip:hour:${clientAddress}`, OTP_CLIENT_HOURLY_LIMIT, OTP_HOUR_SECONDS))
  if (clientBlock !== undefined) {
    return clientBlock
  }
  const {otpDispatch} = options
  if (otpDispatch === undefined) {
    return json({error: 'unavailable'}, HTTP.SERVICE_UNAVAILABLE)
  }
  return requestQueuedCode(request, options, otpDispatch, email)
}

export const signIn = async (request: Request, options: CompanionOptions): Promise<Response> => {
  const input = signInInput.safeParse(await readJson(request, AUTH_INPUT_BYTES))
  if (!input.success) {
    return json({error: 'invalid_request'}, HTTP.BAD_REQUEST)
  }
  const verificationLimit = await allowCodeVerification(options, input.data.email)
  if (verificationLimit !== undefined) {
    return verificationLimit
  }
  const response = await forwardAuth(request, options, '/sign-in/email-otp', input.data)
  await response.body?.cancel()
  if (response.status === HTTP.TOO_MANY_REQUESTS) {
    return codeRateLimit(response.headers.get('Retry-After') ?? undefined)
  }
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
  if (options.otpDispatch !== undefined) {
    const address = await recipientDigest(input.data.email)
    await options.otpDispatch
      .cancel(address)
      .catch(() => console.warn('companion_otp_dispatch_cancel_failed'))
  }
  await rememberSession(session, options)
  const result = json(null, HTTP.NO_CONTENT)
  result.headers.set('Set-Cookie', `${session}; Path=/api/v1; Secure; HttpOnly; SameSite=Strict`)
  const admission = await issueOtpAdmission(input.data.email, options)
  if (admission !== undefined) {
    result.headers.append('Set-Cookie', admission)
  }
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
  const cookie = sessionCookie(request)
  if (cookie === undefined) {
    return clearSessionCookie()
  }
  if (!(await allowSessionForward(cookie, options)).allowed) {
    return json({error: 'limit'}, HTTP.TOO_MANY_REQUESTS)
  }
  const response = await forwardAuth(request, options, '/sign-out', {})
  await response.body?.cancel()
  if (response.ok || response.status === HTTP.UNAUTHORIZED) {
    await options.sessionAdmission
      ?.forget(cookie)
      .catch(() => console.warn('companion_session_admission_failed'))
    return clearSessionCookie()
  }
  return authError(response.status, false)
}
