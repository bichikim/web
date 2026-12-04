export function* comparisonJobs(cases, runs) {
  for (let run = 0; run < runs; run += 1) {
    for (const [variant, scenarios] of cases) {
      const ordered = run % 2 === 0 ? scenarios : [...scenarios].reverse()
      for (const [index, [depth, perNode]] of ordered.entries()) {
        const revisions = (run + index) % 2 === 0 ? ['before', 'after'] : ['after', 'before']
        for (const revision of revisions) {
          yield {depth, perNode, revision, run, variant}
        }
      }
    }
  }
}
