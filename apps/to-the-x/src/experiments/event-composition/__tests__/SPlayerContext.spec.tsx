/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import {fireEvent, render, screen, within} from '@solidjs/testing-library'
import {beforeEach, describe, expect, it} from 'vitest'
import {SPlayerContext} from '../SPlayerContext'
import {usePlayerContext} from '../use-player-context'

beforeEach(() => localStorage.removeItem('to-the-x.experiments.event-composition.context'))
const setup = () => {
  let context!: ReturnType<typeof usePlayerContext>
  render(() => {
    context = usePlayerContext()
    return (
      <SPlayerContext
        value={context.form()}
        invalid={context.failed()}
        onInput={context.edit}
        place="파코토"
        task="repair"
      />
    )
  })
  fireEvent.click(screen.getByText('맥락', {selector: 'summary'}))
  return context
}
describe('SPlayerContext', () => {
  it('should expose current state and research without personality scores and recover from invalid drafts', () => {
    const context = setup()
    expect(screen.queryByRole('textbox', {name: '메모'})).not.toBeInTheDocument()
    const research = within(screen.getByRole('group', {name: '연구 수준'}))
    const analysis = research.getByRole('spinbutton', {name: '분석'})
    for (const field of screen.getAllByRole('spinbutton')) {
      expect(field).toHaveAttribute('min', '0')
      expect(field).toHaveAttribute('max', '10')
      expect(field).toHaveAttribute('step', '0.01')
    }
    expect(screen.getAllByText('0–10')).toHaveLength(11)
    expect(screen.queryByRole('group', {name: '성향'})).not.toBeInTheDocument()
    expect(screen.queryByRole('region', {name: '과거 결정'})).not.toBeInTheDocument()
    fireEvent.input(analysis, {target: {value: '5.3'}})
    fireEvent.input(screen.getByRole('spinbutton', {name: '식량'}), {target: {value: '1.2'}})
    expect(context.value().traits.curiosity).toBe(5)
    expect(context.value().current).toMatchObject({food: 1.2, research: {analysis: 5.3}})
    fireEvent.input(analysis, {target: {value: ''}})
    expect(analysis).toHaveValue(null)
    expect(analysis).toHaveAttribute('aria-invalid', 'true')
    expect(context.failed()).toBe(true)
    expect(context.value().current.research.analysis).toBe(5.3)
    fireEvent.input(analysis, {target: {value: '11'}})
    expect(context.failed()).toBe(true)
    fireEvent.input(analysis, {target: {value: '-1'}})
    expect(context.failed()).toBe(true)
    fireEvent.input(analysis, {target: {value: '10'}})
    expect(context.failed()).toBe(false)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
  it('should persist available artifact ownership using the approved checkboxes', () => {
    const context = setup()
    const artifacts = within(screen.getByRole('group', {name: '아티팩트'}))
    expect(artifacts.getAllByRole('checkbox')).toHaveLength(10)
    expect(artifacts.getByRole('checkbox', {name: '고대 언어 번역기'})).toBeInTheDocument()
    expect(artifacts.getByRole('checkbox', {name: '표본 봉인 장치'})).toBeInTheDocument()
    fireEvent.click(artifacts.getByRole('checkbox', {name: 'AI 보조 로봇'}))
    expect(context.value().artifacts).toEqual([{available: true, id: 'ai-support-robot'}])
    fireEvent.click(artifacts.getByRole('checkbox', {name: '보조 AI 에이전트'}))
    expect(context.value().artifacts).toHaveLength(2)
    fireEvent.click(artifacts.getByRole('checkbox', {name: 'AI 보조 로봇'}))
    expect(context.value().artifacts).toEqual([{available: true, id: 'ai-support-system'}])
    expect(
      JSON.parse(localStorage.getItem('to-the-x.experiments.event-composition.context')!).player
        .artifacts,
    ).toEqual(context.value().artifacts)
  })
})
