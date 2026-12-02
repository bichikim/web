import type {ScanBatch} from '../shared/contracts'

interface FileSearchResult {
  readonly failed: boolean
  readonly paths: string[]
}

/** Keeps the first paths in lexicographic order while checking the entire scan for failures. */
export const findFilePaths = async (
  source: AsyncIterable<ScanBatch>,
  query: string,
  limit: number,
): Promise<FileSearchResult> => {
  const needle = query.toLowerCase()
  let paths: string[] = []
  let failed = false
  for await (const batch of source) {
    failed ||= batch.failed === true
    const last = paths.length < limit ? undefined : paths.at(-1)
    const matches = batch.files
      .filter(
        ({openable, path}) =>
          openable && (last === undefined || path < last) && path.toLowerCase().includes(needle),
      )
      .map(({path}) => path)
    if (matches.length > 0) {
      paths = [...new Set([...paths, ...matches])].sort().slice(0, limit)
    }
  }
  return {failed, paths}
}
