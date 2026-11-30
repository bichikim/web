const engines = new Map()
const warmupDepth = 4
const warmupSubscriptions = 2
const warmupRounds = 5
const candidates = ['array', 'snapshot', 'linked', 'flat', 'routed']
const variants = candidates.flatMap((candidate) =>
  ['supported', 'stress'].map((variant) => `${candidate}-${variant}`),
)

globalThis.onmessage = async ({data}) => {
  try {
    if (!variants.includes(data.variant)) {
      throw new Error('알 수 없는 측정 빌드입니다.')
    }
    let engine = engines.get(data.variant)
    if (!engine) {
      const module = await import(`./${data.variant}/benchmark.js`)
      const wasi = await import(`./${data.variant}/wasi.js`)
      const exports = await module.default()
      wasi.connectMemory(exports.memory)
      module.run_triplet(warmupDepth, warmupSubscriptions, warmupRounds, 1)
      engines.set(data.variant, module)
      engine = module
    }
    const result =
      data.operation === 'event_scenarios'
        ? JSON.parse(engine.event_scenarios())
        : JSON.parse(engine.run_event_case(data.index, data.rounds, data.seed))
    globalThis.postMessage({ok: true, result})
  } catch (error) {
    globalThis.postMessage({
      message: error instanceof Error ? error.message : String(error),
      ok: false,
    })
  }
}
