import {requestWorker} from './worker-request.js'
import {candidateJobs} from './candidate-jobs.js'

const candidates = ['indexed', 'publication']
const variants = ['supported', 'stress']
const runs = 3
const rounds = 11
const width = 32
const seed = 20261114
/* oxlint-disable no-magic-numbers */
const indices = new Map([
  ['supported', [0, 1, 3, 4, 5]],
  ['stress', [0, 3, 4]],
])
const coldCases = new Map([
  [
    'supported',
    [
      [1, 16],
      [16, 1],
    ],
  ],
  ['stress', [[256, 4]]],
])
/* oxlint-enable no-magic-numbers */
const results = []
const cold = []
const matrices = new Map()
const worker = new Worker('./candidate-worker.js', {type: 'module'})
const status = document.getElementById('status')
const progress = document.getElementById('progress')
globalThis.benchmarkState = 'running'
globalThis.benchmarkResults = results
globalThis.benchmarkCold = cold

/* oxlint-disable no-await-in-loop */
try {
  const response = await fetch('./candidates.json')
  if (!response.ok) {
    throw new Error(`측정 메타데이터 오류: HTTP ${response.status}`)
  }
  globalThis.benchmarkMetadata = {
    crossOriginIsolated: globalThis.crossOriginIsolated,
    source: await response.json(),
    userAgent: navigator.userAgent,
  }
  for (const variant of variants) {
    for (const candidate of candidates) {
      const scenarios = await requestWorker(worker, {
        operation: 'event_focus_scenarios',
        variant: `${candidate}-${variant}`,
      })
      const matrix = indices.get(variant).map((index) => ({index, value: scenarios[index]}))
      const previous = matrices.get(variant)
      if (previous && JSON.stringify(previous) !== JSON.stringify(matrix)) {
        throw new Error('측정 조건이 다릅니다.')
      }
      matrices.set(variant, matrix)
    }
  }
  globalThis.benchmarkMetadata.clockQuantumUs = await requestWorker(worker, {
    operation: 'clock',
    variant: 'indexed-supported',
  })
  for (const {candidate, index, run, variant} of candidateJobs(matrices, candidates, runs)) {
    const entry = matrices.get(variant)[index]
    const [workload, depth, perNode] = entry.value
    status.textContent = `${candidate} · ${workload} · ${depth} × ${perNode}`
    const result = await requestWorker(worker, {
      index: entry.index,
      operation: 'case',
      rounds,
      seed: seed + run,
      variant: `${candidate}-${variant}`,
    })
    results.push({...result, candidate, index: entry.index, run, workload})
    progress.value = results.length
  }
  for (const {candidate, index, run, variant} of candidateJobs(coldCases, candidates, runs)) {
    const [depth, perNode] = coldCases.get(variant)[index]
    status.textContent = `${candidate} · 첫 클릭 · ${depth} × ${perNode}`
    const result = await requestWorker(worker, {
      depth,
      operation: 'cold_batches',
      perNode,
      rounds,
      variant: `${candidate}-${variant}`,
      width,
    })
    cold.push({...result, candidate, run, variant})
    progress.value = results.length + cold.length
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
