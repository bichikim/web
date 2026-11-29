import {requestWorker} from './worker-request.js'

// Matrix dimensions are benchmark inputs, kept as literal pairs for comparison.
/* oxlint-disable no-magic-numbers */
const cases = {
  stress: [
    [16, 1],
    [16, 16],
    [32, 1],
    [32, 4],
    [32, 16],
    [64, 1],
    [64, 4],
    [64, 16],
    [128, 1],
    [128, 4],
    [128, 8],
    [256, 1],
    [256, 4],
  ],
  supported: [
    [1, 1],
    [1, 4],
    [1, 16],
    [2, 1],
    [2, 4],
    [2, 8],
    [4, 1],
    [4, 2],
    [4, 4],
    [8, 1],
    [8, 2],
    [16, 1],
  ],
}
/* oxlint-enable no-magic-numbers */
const seed = 20261114
const workers = new Map()
const results = []
const status = document.getElementById('status')
const progress = document.getElementById('progress')
globalThis.benchmarkResults = results
globalThis.benchmarkState = 'running'

try {
  const source = await fetch('./source.json').then((response) => response.json())
  globalThis.benchmarkMetadata = {
    hardwareConcurrency: navigator.hardwareConcurrency,
    source,
    userAgent: navigator.userAgent,
  }
  for (let run = 0; run < 2; run += 1) {
    for (const variant of ['supported', 'stress']) {
      let worker = workers.get(variant)
      if (!worker) {
        worker = new Worker('./worker.js', {type: 'module'})
        workers.set(variant, worker)
      }
      const scenarios = run % 2 === 0 ? cases[variant] : [...cases[variant]].reverse()
      for (const [depth, perNode] of scenarios) {
        status.textContent = `${variant} · 깊이 ${depth} · 노드당 구독 ${perNode} · ${run + 1}/2회`
        // Each measurement must finish before another begins to avoid CPU contention.
        // oxlint-disable-next-line no-await-in-loop
        results.push(await requestWorker(worker, {depth, perNode, seed: seed + run, variant}))
        progress.value = results.length
      }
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
