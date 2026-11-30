const engines = new Map()
const warmupDepth = 4
const warmupSubscriptions = 2
const warmupRounds = 5
const candidates = [
  'array',
  'snapshot',
  'linked',
  'flat',
  'routed',
  'indexed',
  'buffers',
  'publication',
  'granular',
  'prepared',
]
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
    let result
    switch (data.operation) {
      case 'sequence':
        result = JSON.parse(engine.run_sequence(data.depth, data.perNode, 'normal'))
        break
      case 'retention':
        result = JSON.parse(engine.run_retention(data.rebind))
        break
      case 'clock':
        result = engine.clock_quantum_us()
        break
      case 'cold_batches':
        result = JSON.parse(
          engine.run_cold_batches(data.depth, data.perNode, data.rounds, data.width),
        )
        break
      case 'event_scenarios':
        result = JSON.parse(engine.event_scenarios())
        break
      case 'event_focus_scenarios':
        result = JSON.parse(engine.event_focus_scenarios())
        break
      default:
        result = JSON.parse(engine.run_event_case(data.index, data.rounds, data.seed))
    }
    globalThis.postMessage({ok: true, result})
  } catch (error) {
    globalThis.postMessage({
      message: error instanceof Error ? error.message : String(error),
      ok: false,
    })
  }
}
