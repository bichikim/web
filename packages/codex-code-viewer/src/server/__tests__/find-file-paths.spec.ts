import {expect, it} from 'vitest'
import type {ScanBatch} from '../../shared/contracts'
import {findFilePaths} from '../find-file-paths'

const batch = (paths: string[], failed = false): ScanBatch => ({
  complete: true,
  directories: [],
  directory: '',
  failed,
  files: paths.map((path) => ({openable: !path.endsWith('.bin'), path})),
})

it('should retain the first matching files in path order across completed batches', async () => {
  async function* source() {
    yield batch(['z-FILE.ts', 'b-file.ts', 'c-file.ts'])
    yield batch(['a-file.ts', 'abcd.bin', 'a-unrelated.ts', 'a-file.ts'])
  }
  await expect(findFilePaths(source(), 'FILE', 2)).resolves.toEqual({
    failed: false,
    paths: ['a-file.ts', 'b-file.ts'],
  })
})

it('should report an incomplete scan even after filling the result limit', async () => {
  async function* source() {
    yield batch(['a-file.ts'])
    yield batch([], true)
  }
  await expect(findFilePaths(source(), 'file', 1)).resolves.toEqual({
    failed: true,
    paths: ['a-file.ts'],
  })
})
