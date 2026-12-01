/** @vitest-environment jsdom */

import {fireEvent, render, screen, within} from '@solidjs/testing-library'
import {createSignal} from 'solid-js'
import {expect, it, vi} from 'vitest'
import type {WeatherLocation} from 'src/features/weather'
import {useWeatherLocationSearch} from '../../../features/weather/use-location-search'
import {PWeatherLocationSearch} from '../PWeatherLocationSearch'

vi.mock('../../../features/weather/use-location-search', () => ({
  useWeatherLocationSearch: vi.fn(),
}))

const createLocation = (name: string): WeatherLocation => ({
  country: 'US',
  id: `openweather:${name}`,
  name,
  region: '',
})

it('should select the sole search result on Enter when the previous highlight is removed', () => {
  const first = createLocation('Boston')
  const second = createLocation('New York')
  const single = createLocation('Seattle')
  const [results, setResults] = createSignal<ReadonlyArray<WeatherLocation>>([first, second])
  vi.mocked(useWeatherLocationSearch, {partial: true}).mockReturnValue({
    onQueryChange: vi.fn(),
    onSelect: vi.fn(),
    results,
    status: () => 'ready',
  })
  const onChange = vi.fn()
  render(() => <PWeatherLocationSearch onChange={onChange} />)

  const input = screen.getByRole('combobox')
  input.focus()
  fireEvent.input(input, {target: {value: 'east'}})
  expect(within(screen.getByRole('listbox')).getAllByRole('option')).toHaveLength(2)
  fireEvent.keyDown(input, {key: 'ArrowDown'})
  fireEvent.keyDown(input, {key: 'ArrowDown'})
  expect(input).toHaveAttribute('aria-activedescendant')

  fireEvent.input(input, {target: {value: 'seattle'}})
  setResults([single])
  expect(input).not.toHaveAttribute('aria-activedescendant')
  fireEvent.keyDown(input, {key: 'Enter'})

  expect(onChange).toHaveBeenCalledExactlyOnceWith(single)
})
