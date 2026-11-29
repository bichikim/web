import {
  flushPlayerInputs as flush,
  preparePuppetDocument as prepare,
} from '@winter-love/puppet/player'
export * from '@winter-love/puppet/player'

/** Holds only the first preparation after arming, without replacing the actual renderer or Worker. */
export async function preparePuppetDocument(options) {
  if (globalThis.preparationGate?.armed) {
    globalThis.preparationGate.calls += 1
    if (globalThis.preparationGate.failNext) {
      globalThis.preparationGate.failNext = false
      throw Error('Controlled preparation failure')
    }
  }
  const result = await prepare(options)
  const gate = globalThis.preparationGate
  if (gate?.armed && !gate.blocked) {
    gate.blocked = true
    await new Promise((resolve) => {
      gate.release = resolve
    })
  }
  return result
}

export async function flushPlayerInputs(player) {
  const gate = globalThis.flushGate
  if (gate?.failNext) {
    gate.failNext = false
    throw Error('Controlled flush failure')
  }
  const result = await flush(player)
  if (gate?.armed && !gate.blocked) {
    gate.blocked = true
    await new Promise((resolve) => {
      gate.release = resolve
    })
  }
  return result
}
