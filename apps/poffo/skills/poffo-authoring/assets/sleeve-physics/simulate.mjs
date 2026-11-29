import {
  createRuntimeFrame,
  createRuntimeState,
  parseDocumentValue,
} from '@winter-love/puppet/player'

/** Numerical adapter for the same public effect/physics pipeline used by the player. */
export const createSimulation = (document, {physics = true} = {}) => {
  const parsed = parseDocumentValue({...document, motions: [], breath: undefined, look: undefined})
  if (!parsed.ok) throw Error('Simulation document failed validation')
  const store = createRuntimeState({
    document: parsed.document,
    physicsPreview: physics,
    randomSeed: 1,
    onChange() {},
  })
  const frame = createRuntimeFrame({
    state: store.state,
    renderer: {applyFrame() {}},
    sounds: {mouth() {}, sync() {}},
  })
  return {
    step(values, deltaTime = 1 / 60) {
      store.state.parameterValues = values
      frame(deltaTime, !physics)
      return {...store.state.frameValues}
    },
  }
}
