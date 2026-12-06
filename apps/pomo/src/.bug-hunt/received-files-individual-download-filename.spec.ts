// @vitest-environment jsdom
/**
 * createBlobArchive already normalizes Windows-forbidden characters before ZIP entry names
 * (see apps/pomo/src/features/file-transfer/create-blob-archive.ts and its spec).
 * Individual save must apply the same normalization per file-transfer.md (names normalized for save).
 */
import {afterEach, describe, expect, it, vi} from 'vitest'
import {createReceivedFiles} from '../features/file-transfer/received-files'

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const prepareDownload = () => {
  let serial = 0
  vi.stubGlobal('URL', {
    createObjectURL: () => {
      serial += 1
      return `blob:${serial}`
    },
    revokeObjectURL: vi.fn(),
  })
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  return {click, files: createReceivedFiles(1_000_000)}
}

describe('individual received-file download names', () => {
  it('should normalize Windows-forbidden characters in link.download like createBlobArchive does for ZIP', () => {
    const hostileName = 'a<>:|"*?.txt'
    const expectedDownloadName = 'a_______.txt'

    const {click, files} = prepareDownload()
    files.add(new Blob(['single']), hostileName)
    files.save(files.state.files[0].id)

    expect((click.mock.instances[0] as HTMLAnchorElement).download).toBe(expectedDownloadName)
    click.mockRestore()
  })

  it('should preserve Korean file names on individual download', () => {
    const name = '한글 보고서.pdf'
    const {click, files} = prepareDownload()
    files.add(new Blob(['pdf']), name)
    files.save(files.state.files[0].id)

    expect((click.mock.instances[0] as HTMLAnchorElement).download).toBe(name)
    click.mockRestore()
  })
})