import {expect, test} from 'playwright/test'
import {createDemoDocument} from '@winter-love/puppet/player'
import {mkdtemp, rm, stat, writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {cliPath, startHost} from './host'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'

test('should cancel the model stream on navigation and restore a usable editor on return', async ({
  page,
}) => {
  const workspace = await mkdtemp(join(tmpdir(), 'poffo-navigation-'))
  let host: Awaited<ReturnType<typeof startHost>> | undefined
  const errors: string[] = []
  let attachments = 0
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === '/api/events') {
      attachments += 1
    }
  })
  try {
    await writeFile(join(workspace, 'source.json'), JSON.stringify(createDemoDocument()))
    host = await startHost(workspace, 'source.json')
    await page.goto(`${host.connection.url}/editor#poffo-token=${host.connection.token}`)
    const opacity = page.getByRole('spinbutton', {exact: true, name: '파트 불투명도'})
    await expect(opacity).toBeVisible()
    const initialAttachments = attachments
    await page.goto('about:blank')
    expect(errors).toEqual([])
    expect(attachments).toBe(initialAttachments)
    await page.goBack()
    await expect(opacity).toBeVisible()
    const committed = page.waitForResponse(
      (response) =>
        response.url().endsWith('/api/command') &&
        response.request().postDataJSON().input?.type === 'commit',
    )
    await opacity.fill('0.6')
    await opacity.press('Tab')
    expect((await committed).ok()).toBe(true)
    await expect(opacity).toHaveValue('0.6')
    await page.goto('about:blank')
    expect(errors).toEqual([])
  } finally {
    await page.goto('about:blank')
    await host?.close()
    await rm(workspace, {force: true, recursive: true})
  }
})

test('should stop a development host while its editor and HMR connection remain open', async ({
  page,
}) => {
  const workspace = await mkdtemp(join(tmpdir(), 'poffo-dev-stop-'))
  let host: Awaited<ReturnType<typeof startHost>> | undefined
  try {
    await writeFile(join(workspace, 'source.json'), JSON.stringify(createDemoDocument()))
    host = await startHost(workspace, 'source.json', 'dev')
    const connected = page.waitForEvent('websocket', {
      predicate: (socket) => socket.url().includes('token='),
    })
    await page.goto(`${host.connection.url}/editor#poffo-token=${host.connection.token}`)
    await expect(page.getByRole('spinbutton', {exact: true, name: '파트 불투명도'})).toBeVisible()
    await connected
    const result = await promisify(execFile)(process.execPath, [
      cliPath,
      'stop',
      '--workspace',
      workspace,
    ])
    expect(JSON.parse(result.stdout)).toEqual({ok: true})
    await expect
      .poll(async () =>
        stat(join(workspace, '.poffo/connection.json')).then(
          () => true,
          () => false,
        ),
      )
      .toBe(false)
  } finally {
    await page.goto('about:blank')
    await host?.close()
    await rm(workspace, {force: true, recursive: true})
  }
})
