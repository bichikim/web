function matrixJobs(matrix, variant, run, candidates) {
  const indices = matrix.map((_, index) => index)
  const ordered = run % 2 === 0 ? indices : indices.toReversed()
  return ordered.flatMap((index) => {
    const offset = (index + run) % candidates.length
    const rotated = [...candidates.slice(offset), ...candidates.slice(0, offset)]
    return rotated.map((candidate) => ({candidate, index, run, variant}))
  })
}

export function candidateJobs(matrices, candidates, runs) {
  return Array.from({length: runs}, (_, run) => run).flatMap((run) =>
    [...matrices].flatMap(([variant, matrix]) => matrixJobs(matrix, variant, run, candidates)),
  )
}
