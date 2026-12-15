/** @vitest-environment jsdom */

import {cleanup, render, screen} from '@solidjs/testing-library'
import {afterEach, expect, it} from 'vitest'
import {createSignal} from 'solid-js'

import type {FeatureRequest} from '../../features/feature-requests'
import {AdminFeatureRequestCard} from '../components/admin-feature-requests/AdminFeatureRequestCard'
import {getStatusLabel} from '../components/feature-requests/get-status-label'

const baseRequest: FeatureRequest = {
  createdAt: '2026-09-17T01:00:00.000Z',
  description: '설명',
  id: 'request',
  status: 'voting',
  targetVoteCount: 10,
  title: '새 기능',
  voteCount: 2,
  votedByCurrentUser: false,
}

afterEach(() => {
  cleanup()
})

it('should sync status controls when the request prop changes after a list refresh', () => {
  const [request, setRequest] = createSignal(baseRequest)
  render(() => (
    <AdminFeatureRequestCard disabled={false} onSave={async () => null} request={request()} />
  ))

  const votingLabel = getStatusLabel('voting')
  const confirmedLabel = getStatusLabel('confirmed')
  expect(screen.getByRole('button', {name: votingLabel, pressed: true})).toBeInTheDocument()

  setRequest({...baseRequest, status: 'confirmed'})

  expect(screen.getByText(confirmedLabel)).toBeInTheDocument()
  expect(
    screen.getByRole('button', {name: confirmedLabel, pressed: true}),
  ).toBeInTheDocument()
})