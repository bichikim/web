import {test as base, expect, type Page} from 'playwright/test'
import {readFileSync} from 'node:fs'
import {mkdtemp, rm} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {startHost} from '../backend/host'

interface DesktopMenuItem {
  readonly id: string
  readonly text?: string
  readonly accelerator?: string
  readonly enabled: boolean
}

interface DesktopHarness {
  readonly items: () => ReadonlyArray<DesktopMenuItem>
  readonly activate: (id: string) => void
  readonly attachment: () => string | undefined
  readonly savedFiles: () => ReadonlyArray<string>
  readonly selectFile: (file: DesktopFileSelection | null) => void
}

interface DesktopFileSelection {
  readonly name: string
  readonly bytes: ReadonlyArray<number>
}

declare global {
  var poffoDesktop: DesktopHarness
}

interface DesktopOptions {
  readonly platform: 'MacIntel' | 'Win32'
  readonly rejectInitialization?: boolean
  readonly automaticAction?: string
  readonly initialFile?: DesktopFileSelection
  readonly rejectRead?: boolean
}

interface DesktopBackend {
  readonly connection: Awaited<ReturnType<typeof startHost>>['connection']
  readonly workspace: string
}

interface DesktopSetup extends DesktopOptions {
  readonly backend: DesktopBackend
  readonly permissions: ReadonlyArray<string>
}

interface MenuOptions {
  readonly defaultPath?: string
  readonly id?: string
  readonly text?: string
  readonly accelerator?: string
  readonly enabled?: boolean
}
interface Resource {
  readonly id: string
  readonly options: MenuOptions
  readonly callback: number
  enabled: boolean
  index: number
}
interface CommandArguments {
  readonly rid?: number
  readonly handler?: {readonly id: number}
  readonly options?: MenuOptions
  readonly enabled?: boolean
  readonly path?: string
}

/** Replaces native IPC while keeping application code and the actual Node host. */
const registerDesktop = (setup: DesktopSetup) => {
  const {
    automaticAction,
    backend,
    initialFile,
    permissions,
    platform,
    rejectInitialization,
    rejectRead,
  } = setup
  let sequence = 0
  let attachment: string | undefined
  let automaticSent = false
  type IpcCallback = (message: unknown) => void
  const callbacks = new Map<number, IpcCallback>()
  const resources = new Map<number, Resource>()
  const selections: Array<DesktopFileSelection | null> =
    initialFile === undefined ? [] : [initialFile]
  const savedFiles: string[] = []
  const selectedFiles = new Map<string, DesktopFileSelection>()
  const openDialog = () => {
    if (!permissions.includes('dialog:allow-open')) {
      throw new Error('File dialog permission denied')
    }
    const file = selections.shift()
    if (file === undefined || file === null) {
      return null
    }
    const path = `/selected/${file.name}`
    selectedFiles.set(path, file)
    return path
  }
  const readSelected = (path: string) => {
    const file = selectedFiles.get(path)
    if (rejectRead || !permissions.includes('fs:allow-read-file') || file === undefined) {
      throw new Error('File read permission denied')
    }
    return new Uint8Array(file.bytes).buffer
  }
  const createMenu = (args: CommandArguments) => {
    if (rejectInitialization) {
      throw new Error('Native menu unavailable')
    }
    sequence += 1
    const id = args.options?.id ?? `menu:${sequence}`
    resources.set(sequence, {
      callback: args.handler!.id,
      enabled: args.options?.enabled !== false,
      id,
      index: 0,
      options: args.options ?? {},
    })
    return [sequence, id]
  }
  const updateEnabled = (args: CommandArguments) => {
    const resource = resources.get(args.rid!)!
    resource.enabled = args.enabled === true
    if (
      automaticAction !== undefined &&
      !automaticSent &&
      resource.enabled &&
      resource.id === automaticAction
    ) {
      automaticSent = true
      queueMicrotask(() => globalThis.poffoDesktop.activate(automaticAction))
    }
  }
  const saveDialog = (name: string | undefined) => {
    if (!permissions.includes('dialog:allow-save') || name === undefined) {
      throw new Error('Save dialog unavailable')
    }
    return `/selected/${name}`
  }
  const writeSelected = (path: string | undefined) => {
    if (!permissions.includes('fs:allow-write-file') || path === undefined) {
      throw new Error('File write permission denied')
    }
    savedFiles.push(decodeURIComponent(path))
  }
  const invoke = async (
    command: string,
    args: CommandArguments,
    options?: {headers?: {path?: string}},
  ) => {
    if (command.startsWith('plugin:menu|') && !permissions.includes('core:menu:default')) {
      throw new Error('Menu API permission denied')
    }
    if (command === 'connect_backend') {
      return {...backend, owned: true}
    }
    const handlers: Record<string, () => unknown> = {
      'plugin:dialog|open': openDialog,
      'plugin:dialog|save': () => saveDialog(args.options?.defaultPath),
      'plugin:fs|read_file': () => readSelected(args.path!),
      'plugin:fs|write_file': () => writeSelected(options?.headers?.path),
      'plugin:menu|new': () => createMenu(args),
      'plugin:menu|set_as_app_menu': () => (attachment = 'app'),
      'plugin:menu|set_as_help_menu_for_nsapp': () => undefined,
      'plugin:menu|set_as_window_menu': () => (attachment = 'window'),
      'plugin:menu|set_as_windows_menu_for_nsapp': () => undefined,
      'plugin:menu|set_enabled': () => updateEnabled(args),
      'plugin:path|basename': () => selectedFiles.get(args.path!)?.name,
      'plugin:resources|close': () => undefined,
    }
    if (Object.hasOwn(handlers, command)) {
      return handlers[command]()
    }
    throw new Error(`Unexpected desktop command: ${command}`)
  }
  Object.defineProperty(navigator, 'platform', {configurable: true, value: platform})
  Object.assign(globalThis, {
    __TAURI_INTERNALS__: {
      invoke,
      metadata: {currentWindow: {label: 'main'}},
      transformCallback: (callback: (message: unknown) => void) => {
        sequence += 1
        callbacks.set(sequence, callback)
        return sequence
      },
      unregisterCallback: (id: number) => callbacks.delete(id),
    },
    isTauri: true,
    poffoDesktop: {
      activate: (id: string) => {
        const item = [...resources.values()].find((item) => item.id === id)
        if (item === undefined || !item.enabled) {
          throw new Error(`Native menu item unavailable: ${id}`)
        }
        callbacks.get(item.callback)!({index: item.index, message: id})
        item.index += 1
      },
      attachment: () => attachment,
      items: () =>
        [...resources.values()].map((item) => ({
          ...item.options,
          enabled: item.enabled,
          id: item.id,
        })),
      savedFiles: () => [...savedFiles],
      selectFile: (file: DesktopFileSelection | null) => selections.push(file),
    },
  })
}

const installDesktop = async (page: Page, options: DesktopOptions, backend: DesktopBackend) => {
  const capability: {readonly permissions: ReadonlyArray<string>} = JSON.parse(
    readFileSync(new URL('../../src-tauri/capabilities/desktop.json', import.meta.url), 'utf8'),
  )
  await page.addInitScript(registerDesktop, {
    ...options,
    backend,
    permissions: capability.permissions,
  })
}

export const activateMenu = async (page: Page, id: string) => {
  await expect
    .poll(() =>
      page.evaluate(
        (id) => globalThis.poffoDesktop.items().find((item) => item.id === id)?.enabled,
        id,
      ),
    )
    .toBe(true)
  await page.evaluate((id) => globalThis.poffoDesktop.activate(id), id)
}

interface DesktopFixtures {
  readonly installDesktop: (options: DesktopOptions) => Promise<void>
}

export const test = base.extend<DesktopFixtures>({
  installDesktop: async ({baseURL, page}, use) => {
    expect(baseURL).toBeDefined()
    const workspace = await mkdtemp(join(tmpdir(), 'poffo-desktop-e2e-'))
    let host: Awaited<ReturnType<typeof startHost>> | undefined
    try {
      host = await startHost(workspace, undefined, 'start', new URL(baseURL!).origin)
      const {connection} = host
      await use((options) => installDesktop(page, options, {connection, workspace}))
    } finally {
      await host?.close()
      await rm(workspace, {force: true, recursive: true})
    }
  },
})
