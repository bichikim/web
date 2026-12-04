import {comparisonJobs} from './comparison-jobs.js'
import {requestWorker} from './worker-request.js'

const runs = 2
const seed = 20261114
const workers = new Map()
const cases = new Map()
const results = []
const rebinding = []
const status = document.getElementById('status')
const progress = document.getElementById('progress')
globalThis.benchmarkResults = results
globalThis.benchmarkRebinding = rebinding
globalThis.benchmarkState = 'running'

// Timing jobs must run sequentially to keep the CPU free of other benchmark jobs.
/* oxlint-disable no-await-in-loop */
try {
  const response = await fetch('./source.json')
  if (!response.ok) {
    throw new Error(`측정 메타데이터를 읽지 못했습니다: HTTP ${response.status}`)
  }
  const source = await response.json()
  globalThis.benchmarkMetadata = {
    hardwareConcurrency: navigator.hardwareConcurrency,
    source,
    userAgent: navigator.userAgent,
  }
  for (const variant of ['supported', 'stress']) {
    for (const revision of ['before', 'after']) {
      const key = revision === 'before' ? `before-${variant}` : variant
      const worker = new Worker('./worker.js', {type: 'module'})
      workers.set(key, worker)
      const scenarios = await requestWorker(worker, {operation: 'scenarios', variant: key})
      const previous = cases.get(variant)
      if (previous && JSON.stringify(previous) !== JSON.stringify(scenarios)) {
        throw new Error('최적화 전후의 측정 조건이 다릅니다.')
      }
      cases.set(variant, scenarios)
    }
  }
  // These dimensions also exercise a plan rebuild on every click.
  /* oxlint-disable no-magic-numbers */
  const changingCases = new Map([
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
  const workloads = [
    {destination: results, matrix: cases, workload: 'stable'},
    {destination: rebinding, matrix: changingCases, workload: 'rebind'},
  ]
  for (const {destination, matrix, workload} of workloads) {
    for (const {depth, perNode, revision, run, variant} of comparisonJobs(matrix, runs)) {
      const key = revision === 'before' ? `before-${variant}` : variant
      status.textContent = `${workload} · ${revision} · ${variant} · ${depth} × ${perNode} · ${run + 1}/${runs}`
      const result = await requestWorker(workers.get(key), {
        depth,
        operation: workload,
        perNode,
        seed: seed + run,
        variant: key,
      })
      destination.push({...result, revision, run, workload})
      progress.value = results.length + rebinding.length
    }
  }
  globalThis.benchmarkState = 'complete'
  status.textContent = '측정 완료'
  document.getElementById('results').textContent = JSON.stringify(results, null, 2)
} catch (error) {
  globalThis.benchmarkState = 'failed'
  status.textContent = error instanceof Error ? error.message : String(error)
} finally {
  for (const worker of workers.values()) {
    worker.terminate()
  }
}
/* oxlint-enable no-await-in-loop */
