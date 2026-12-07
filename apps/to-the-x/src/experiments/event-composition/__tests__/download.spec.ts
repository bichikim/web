/** @vitest-environment jsdom */
import {storyChoices, storyEndings} from './story-fixtures'
import {afterEach, describe, expect, it, vi} from 'vitest'
import {downloadComposition} from '../download'
import {randomDraft} from '../random-draft'
import {EFFECT_CONTEXT, EFFECT_PLANS} from './effect-fixtures'
import {applyOutcomeEffects} from '../../../game/events/apply-outcome-effects'
import type {PlaybackSnapshot} from '../playback-types'

const readBlob = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsText(blob)
  })

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})
describe('downloadComposition', () => {
  it('should export prepared plans and applied changes in JSON', async () => {
    const applied = applyOutcomeEffects({
      context: EFFECT_CONTEXT,
      ...EFFECT_PLANS[0],
      resolution: 'event',
    })
    if (!applied.ok) {
      throw new Error('Invalid fixture')
    }
    const snapshot: PlaybackSnapshot = {
      changes: applied.changes,
      context: applied.context,
      state: {amount: 1, kind: 'finished', outcome: 'success', turns: 1},
      story: {
        choices: storyChoices('조사한다.', '무시한다.'),
        context: EFFECT_CONTEXT,
        outcomes: storyEndings([{...EFFECT_PLANS[0], story: '금속을 회수했다.', title: '획득'}]),
        story: '기록을 발견했다.',
        title: '기록',
      },
    }
    const blobs: Blob[] = []
    vi.stubGlobal('URL', {
      createObjectURL: (blob: Blob) => {
        blobs.push(blob)
        return 'blob:event'
      },
      revokeObjectURL: vi.fn(),
    })
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    expect(downloadComposition(randomDraft(731), snapshot)).toBe(true)
    const exported = JSON.parse(await readBlob(blobs[0]))
    expect(exported.playback).toEqual(snapshot)
    expect(exported.playback.changes[0]).toMatchObject({
      after: 81,
      before: 80,
      target: 'stock:metal',
    })
  })
  it('should validate again at the download boundary and produce no file for invalid input', () => {
    const createObjectURL = vi.fn()
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    vi.stubGlobal('URL', {createObjectURL})
    expect(downloadComposition({...randomDraft(731), failure: 'false'})).toBe(false)
    expect(downloadComposition({...randomDraft(731), deadline: 1, minimumTurns: 2})).toBe(false)
    expect(createObjectURL).not.toHaveBeenCalled()
    expect(click).not.toHaveBeenCalled()
  })
  it('should export settings, event and narration from one validated configuration', async () => {
    const blobs: Blob[] = []
    const createObjectURL = vi.fn((blob: Blob) => {
      blobs.push(blob)
      return 'blob:event'
    })
    const revokeObjectURL = vi.fn()
    vi.stubGlobal('URL', {createObjectURL, revokeObjectURL})
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    const draft = randomDraft(731)
    expect(downloadComposition(draft)).toBe(true)
    const contents = await readBlob(blobs[0])
    const artifact = JSON.parse(contents)
    expect(artifact.draft).toEqual(draft)
    expect(artifact.event.work).toMatchObject({
      amount: draft.workload,
      deadline: draft.deadline,
      perTurn: draft.rate,
    })
    expect(artifact.narration.actions[0]).toMatchObject({
      perTurn: draft.rate,
      workload: draft.workload,
    })
    expect(artifact.narration.planet).toEqual(artifact.event.planet)
    expect(click).toHaveBeenCalledOnce()
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:event')
  })
})
