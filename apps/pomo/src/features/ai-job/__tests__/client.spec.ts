/** @vitest-environment node */

import {afterEach, beforeEach, expect, it, vi} from 'vitest'

const apiMocks = vi.hoisted(() => ({
  apiJsonRequest: vi.fn(),
}))
const sessionMocks = vi.hoisted(() => ({readStoredAppSession: vi.fn()}))

vi.mock('../../api-json', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../api-json')>()),
  apiJsonRequest: apiMocks.apiJsonRequest,
}))
vi.mock('../../user-auth/app-session', () => sessionMocks)

import {aiJobClient} from '../client'

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubEnv('VITE_POMO_IS_APPS_IN_TOSS', '')
  sessionMocks.readStoredAppSession.mockResolvedValue(null)
  apiMocks.apiJsonRequest.mockImplementation(async () =>
    Response.json({available: true, modelId: 'gpt-5.6-luna'}),
  )
})

afterEach(() => {
  vi.unstubAllEnvs()
})

it('should use the web session cookie for AI access', async () => {
  await aiJobClient.readTextAccess()

  expect(apiMocks.apiJsonRequest).toHaveBeenCalledWith(
    'ai/access',
    expect.objectContaining({credentials: 'include'}),
  )
  expect(sessionMocks.readStoredAppSession).not.toHaveBeenCalled()
})

it('should use the stored Apps-in-Toss bearer token for AI access', async () => {
  vi.stubEnv('VITE_POMO_IS_APPS_IN_TOSS', 'true')
  sessionMocks.readStoredAppSession.mockResolvedValue('toss-token')

  await aiJobClient.readTextAccess()

  expect(apiMocks.apiJsonRequest).toHaveBeenCalledWith(
    'ai/access',
    expect.objectContaining({headers: {Authorization: 'Bearer toss-token'}}),
  )
})

it('should preserve a stable server error code from an AI response', async () => {
  apiMocks.apiJsonRequest.mockResolvedValue(
    new Response(JSON.stringify({error: 'not-entitled'}), {status: 403}),
  )

  await expect(aiJobClient.readTextAccess()).rejects.toMatchObject({
    code: 'not-entitled',
    status: 403,
  })
})

// Exercise the retained implementation without changing the production release decision.
vi.mock('src/features/ai-job/release', () => ({SERVER_AI_RELEASED: true}))

it('should return the text result carried by the job response', async () => {
  const result = {text: 'Server-generated dialogue'}
  apiMocks.apiJsonRequest.mockResolvedValueOnce(Response.json({result}))

  await expect(aiJobClient.getJobResult('job-1')).resolves.toEqual(result)
})

it('should return the saved artifact result carried by the save response', async () => {
  const result = {
    artifact: {
      contentType: 'audio/mpeg',
      expiresAt: '2026-09-20T00:10:00.000Z',
      url: 'https://private.example.test/signed.mp3',
    },
  }
  apiMocks.apiJsonRequest.mockResolvedValueOnce(Response.json({result, saved: true}))

  await expect(aiJobClient.saveJobArtifact('job-1')).resolves.toEqual(result)
})
