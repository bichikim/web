/** @vitest-environment jsdom */

import {cleanup, fireEvent, render, screen, waitFor} from '@solidjs/testing-library'
import {afterEach, expect, it, vi} from 'vitest'

import {SCodexQuestion} from '../components/SCodexQuestion'

const request = {
  id: 'request-one',
  questions: [
    {id: 'color', options: [{description: '밝은 색', label: '파랑'}], question: '어떤 색상인가요?'},
  ],
  sessionId: 'chat-one',
  turnId: 'turn-one',
}

afterEach(() => {
  cleanup()
})

it('should release busy state after a successful answer while the question remains mounted', async () => {
  const answer = vi.fn().mockResolvedValue(undefined)
  render(() => <SCodexQuestion request={request} onAnswer={answer} />)

  fireEvent.click(screen.getByRole('button', {name: '파랑 밝은 색'}))
  fireEvent.click(screen.getByRole('button', {name: '답변 보내기'}))

  await waitFor(() => expect(answer).toHaveBeenCalledOnce())
  expect(screen.getByRole('button', {name: '답변 보내기'})).not.toBeDisabled()
  expect(screen.getByRole('textbox')).not.toBeDisabled()
})