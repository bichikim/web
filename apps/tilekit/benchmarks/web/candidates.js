import {requestWorker} from './worker-request.js'
import {candidateJobs} from './candidate-jobs.js'

const focused = new URLSearchParams(location.search).has('focus')
const candidates = focused
  ? ['array', 'routed', 'indexed']
  : ['array', 'snapshot', 'linked', 'flat', 'routed']
const variants = ['supported', 'stress']
const runs = 3
const rounds = 11
const seed = 20261114
/* oxlint-disable no-magic-numbers */
const focusIndices = new Map([
  ['supported', [0, 1, 3, 4, 5, 6, 8, 9]],
  ['stress', [0, 3, 4, 7, 8]],
])
/* oxlint-enable no-magic-numbers */
const worker = new Worker('./candidate-worker.js', {type: 'module'})
const results = []
const status = document.getElementById('status')
const progress = document.getElementById('progress')
globalThis.benchmarkState = 'running'
globalThis.benchmarkResults = results

// Run timing jobs sequentially; other workers remain idle.
/* oxlint-disable no-await-in-loop */
try {
  const metadata = await fetch('./candidates.json')
  if (!metadata.ok) {
    throw new Error(`측정 메타데이터 오류: HTTP ${metadata.status}`)
  }
  globalThis.benchmarkMetadata = {
    source: await metadata.json(),
    userAgent: navigator.userAgent,
  }
  const matrices = new Map()
  for (const variant of variants) {
    for (const candidate of candidates) {
      const key = `${candidate}-${variant}`
      const operation = focused ? 'event_focus_scenarios' : 'event_scenarios'
      const scenarios = await requestWorker(worker, {operation, variant: key})
      const selected = focusIndices.get(variant)
      const matrix = focused
        ? selected.map((index) => ({index, value: scenarios[index]}))
        : scenarios
      const previous = matrices.get(variant)
      if (previous && JSON.stringify(previous) !== JSON.stringify(matrix)) {
        throw new Error('후보의 측정 조건이 다릅니다.')
      }
      matrices.set(variant, matrix)
    }
  }
  progress.max =
    [...matrices.values()].reduce((total, matrix) => total + matrix.length, 0) *
    candidates.length *
    runs
  for (const {candidate, index, run, variant} of candidateJobs(matrices, candidates, runs)) {
    const matrix = matrices.get(variant)
    const entry = focused ? matrix[index] : {index, value: matrix[index]}
    const key = `${candidate}-${variant}`
    const [workload, depth, perNode] = entry.value
    status.textContent = `${candidate} · ${workload} · ${depth} × ${perNode} · ${run + 1}/${runs}`
    const result = await requestWorker(worker, {
      index: entry.index,
      operation: 'case',
      rounds,
      seed: seed + run,
      variant: key,
    })
    results.push({...result, candidate, index: entry.index, run, workload})
    progress.value = results.length
  }
  globalThis.benchmarkState = 'complete'
  status.textContent = '측정 완료'
} catch (error) {
  globalThis.benchmarkState = 'failed'
  status.textContent = error instanceof Error ? error.message : String(error)
} finally {
  worker.terminate()
}
/* oxlint-enable no-await-in-loop */
