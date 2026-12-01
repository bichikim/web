import {expect, test} from 'playwright/test'

test('uses refreshed WASI memory after growth and preserves memory after a failed growth', async ({
  page,
}) => {
  await page.goto('/?example=frames')
  await expect(
    page.getByRole('button', {exact: true, name: '같은 프레임에 두 번 클릭'}),
  ).toBeEnabled()
  const result = await page.evaluate(async () => {
    const {createWasi} = await import(new URL('./create-wasi.js', location.href).href)
    const memory = new WebAssembly.Memory({initial: 1, maximum: 2})
    const messages: string[] = []
    const wasi = createWasi({
      getMemory: () => memory,
      monotonic: () => 10.25,
      realtime: () => 100,
      stderr: (message: string) => messages.push(message),
      stdout: (message: string) => messages.push(message),
    })
    wasi.clockTimeGet(1, 0n, 0)
    const old = memory.buffer
    memory.grow(1)
    const grown = wasi.clockTimeGet(1, 0n, 65_536)
    let rejected = false
    try {
      memory.grow(1)
    } catch (error) {
      rejected = error instanceof RangeError
    }
    const retained = wasi.clockTimeGet(1, 0n, 65_544)
    const data = new DataView(memory.buffer)
    data.setUint32(0, 1024, true)
    data.setUint32(4, 2, true)
    new Uint8Array(memory.buffer, 1024, 2).set([111, 107])
    const write = wasi.writeDescriptor(1, 0, 1, 65_552)
    return {
      detached: old.byteLength === 0,
      grown,
      messages,
      rejected,
      retained,
      time: data.getBigUint64(65_544, true).toString(),
      write,
      written: data.getUint32(65_552, true),
    }
  })
  expect(result).toEqual({
    detached: true,
    grown: 0,
    messages: ['ok'],
    rejected: true,
    retained: 0,
    time: '10250000',
    write: 0,
    written: 2,
  })
  await page.getByRole('button', {exact: true, name: '같은 프레임에 두 번 클릭'}).click()
  await expect(page.locator('#frame-state')).toContainText('순서 1 → 2 · 입력 2')
  await expect(page.locator('#error')).toBeHidden()
})

test('preserves UTF-8 text split across iovecs in the deployed WASI host', async ({page}) => {
  await page.goto('/?example=frames')
  const result = await page.evaluate(async () => {
    const {createWasi} = await import(new URL('./create-wasi.js', location.href).href)
    const memory = new WebAssembly.Memory({initial: 1})
    const messages: string[] = []
    const wasi = createWasi({
      getMemory: () => memory,
      monotonic: () => 0,
      realtime: () => 0,
      stderr: () => {},
      stdout: (message: string) => messages.push(message),
    })
    const bytes = new TextEncoder().encode('한글')
    new Uint8Array(memory.buffer, 32, bytes.length).set(bytes)
    const view = new DataView(memory.buffer)
    view.setUint32(0, 32, true)
    view.setUint32(4, 2, true)
    view.setUint32(8, 34, true)
    view.setUint32(12, bytes.length - 2, true)
    return {
      status: wasi.writeDescriptor(1, 0, 2, 16),
      text: messages.join(''),
      written: view.getUint32(16, true),
    }
  })
  expect(result).toEqual({status: 0, text: '한글', written: 6})
})
