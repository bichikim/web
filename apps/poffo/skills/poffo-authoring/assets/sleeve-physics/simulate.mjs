import {
  createRuntimeFrame,
  createRuntimeState,
  parseDocumentValue,
} from '@winter-love/puppet/player'

const FRAMES_PER_SECOND = 60
const ignoreOutput = () => undefined

/** Numerical adapter for the same public effect/physics pipeline used by the player. */
export const createSimulation = (document, {physics = true} = {}) => {
  const parsed = parseDocumentValue({...document, breath: undefined, look: undefined, motions: []})
  if (!parsed.ok) {
    throw Error('Simulation document failed validation')
  }
  const store = createRuntimeState({
    document: parsed.document,
    onChange: ignoreOutput,
    physicsPreview: physics,
    randomSeed: 1,
  })
  const frame = createRuntimeFrame({
    renderer: {applyFrame: ignoreOutput},
    sounds: {mouth: ignoreOutput, sync: ignoreOutput},
    state: store.state,
  })
  return {
    step(values, deltaTime = 1 / FRAMES_PER_SECOND) {
      store.state.parameterValues = values
      frame(deltaTime, !physics)
      return {...store.state.frameValues}
    },
  }
}
