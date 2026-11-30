import {afterEach, beforeEach, expect, test} from 'vitest'
import {mkdtemp, rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js'
import {startNodeHost} from '../../backend/node/start-node-host'

let workspace: string
beforeEach(async () => {
  workspace = await mkdtemp(join(tmpdir(), 'poffo-mcp-'))
})
afterEach(async () => {
  await rm(workspace, {force: true, recursive: true})
})

test('should reuse a caller request ID across MCP retries and reject a changed payload', async () => {
  const host = await startNodeHost({workspace})
  const client = new Client({name: 'poffo-retry-regression', version: '1'})
  try {
    await client.connect(
      new StdioClientTransport({
        args: [
          fileURLToPath(new URL('../../../bin/poffo.mjs', import.meta.url)),
          'mcp',
          '--workspace',
          workspace,
        ],
        command: process.execPath,
        stderr: 'pipe',
      }),
    )
    const tools = await client.listTools()
    const operation = tools.tools.find((tool) => tool.name === 'poffo_call')
    expect(operation?.inputSchema.properties?.requestId).toMatchObject({
      minLength: 1,
      type: 'string',
    })
    expect(operation?.inputSchema.required).not.toContain('requestId')
    const patch = [{op: 'add', path: '/framesPerSecond', value: 48}]
    const preview = await host.service.execute({
      input: {expectedRevision: 0, patch},
      operation: 'edit.preview',
      requestId: 'preview',
    })
    if (!preview.ok || typeof preview.value !== 'object' || preview.value === null) {
      throw new Error('Preview failed')
    }
    const args = {input: {...preview.value, patch}, operation: 'edit.apply', requestId: 'mcp-retry'}
    const first = await client.callTool({arguments: args, name: 'poffo_call'})
    expect(first.structuredContent).toMatchObject({ok: true, revision: 1})
    const duplicate = await client.callTool({arguments: args, name: 'poffo_call'})
    expect(duplicate.structuredContent).toEqual(first.structuredContent)
    expect(host.model.read().undoCount).toBe(1)
    const conflict = await client.callTool({
      arguments: {...args, input: {...args.input, expectedRevision: 1}},
      name: 'poffo_call',
    })
    expect(conflict).toMatchObject({
      isError: true,
      structuredContent: {error: {code: 'request-id-conflict'}, ok: false},
    })
    expect(host.model.read().undoCount).toBe(1)
  } finally {
    await client.close()
    await host.close(true)
  }
})
