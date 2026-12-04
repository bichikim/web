/** @vitest-environment jsdom */

import {fireEvent, render, screen} from '@solidjs/testing-library'
import {expect, it, vi} from 'vitest'
import {useCustomAlbumCoverEditor} from '../use-custom-album-cover-editor'

it.each(['cover.JPG', 'cover.png', 'cover.webp'])(
  'should send %s with an empty MIME type to the cover cropper',
  (name) => {
    const onErrorMessage = vi.fn()
    const CoverInput = () => {
      const editor = useCustomAlbumCoverEditor({getTrackBytes: () => 0, onErrorMessage})
      return (
        <>
          <input aria-label="Cover image" onChange={editor.handleCoverImageSelected} type="file" />
          <output>{editor.coverImageFile()?.name}</output>
        </>
      )
    }
    render(() => <CoverInput />)
    const file = new File(['image'], name)
    fireEvent.change(screen.getByLabelText('Cover image'), {target: {files: [file]}})

    expect(screen.getByRole('status')).toHaveTextContent(name)
    expect(onErrorMessage).toHaveBeenCalledExactlyOnceWith(null)
  },
)
