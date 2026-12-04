const warmupDepth = 4
const warmupSubscriptions = 2
const warmupRounds = 5
const rounds = 21
let engine

globalThis.onmessage = async ({data}) => {
  try {
    if (!engine) {
      const candidates = ['array', 'snapshot', 'linked', 'flat', 'routed']
      const variants = ['supported', 'stress', 'before-supported', 'before-stress']
      const candidateVariants = candidates.flatMap((candidate) =>
        ['supported', 'stress'].map((variant) => `${candidate}-${variant}`),
      )
      if (![...variants, ...candidateVariants].includes(data.variant)) {
        throw new Error('알 수 없는 측정 빌드입니다.')
      }
      const module = await import(`./${data.variant}/benchmark.js`)
      const wasi = await import(`./${data.variant}/wasi.js`)
      const exports = await module.default()
      wasi.connectMemory(exports.memory)
      engine = module
      engine.run_triplet(warmupDepth, warmupSubscriptions, warmupRounds, 1)
    }
    let result
    switch (data.operation) {
      case 'event_scenarios':
        result = JSON.parse(engine.event_scenarios())
        break
      case 'case':
        result = JSON.parse(engine.run_event_case(data.index, data.rounds, data.seed))
        break
      case 'scenarios':
        result = JSON.parse(engine.benchmark_scenarios())
        break
      case 'rebind':
        result = JSON.parse(engine.run_rebinding(data.depth, data.perNode, rounds, data.seed))
        break
      default:
        result = JSON.parse(engine.run_triplet(data.depth, data.perNode, rounds, data.seed))
    }
    globalThis.postMessage({ok: true, result})
  } catch (error) {
    globalThis.postMessage({
      message: error instanceof Error ? error.message : String(error),
      ok: false,
    })
  }
}
