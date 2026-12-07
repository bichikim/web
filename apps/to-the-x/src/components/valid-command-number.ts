import {DAILY_DECIMALS, dailyRate, DAYS_PER_MONTH} from '../game/journey-time'
import type {CommandNumberRange} from './command'

export const validCommandNumber = (
  range: CommandNumberRange | undefined,
  text: string,
): boolean => {
  const value = Number(text)
  return (
    range !== undefined &&
    text.trim() !== '' &&
    Number.isFinite(value) &&
    value >= range.min &&
    value <= range.max &&
    (range.unit === 'daily' || Number.isInteger((value - range.min) / range.step))
  )
}

export const dailyEnergyInput = (amount: number): number =>
  Number(dailyRate(amount).toFixed(DAILY_DECIMALS))
export const monthlyEnergyInput = (daily: number): number => Math.round(daily * DAYS_PER_MONTH)

export const dailyEnergyRange = (min: number, max: number): CommandNumberRange => ({
  max: dailyEnergyInput(max),
  min: dailyEnergyInput(min),
  step: 1,
  unit: 'daily',
})

export const normalizeCommandNumber = (range: CommandNumberRange, text: string): string =>
  range.unit === 'daily' && validCommandNumber(range, text)
    ? String(dailyEnergyInput(monthlyEnergyInput(Number(text))))
    : text

export const stepCommandNumber = (
  range: CommandNumberRange,
  text: string,
  direction: number,
): string => {
  const current = Number(text)
  if (text.trim() === '' || !Number.isFinite(current)) {
    return String(range.min)
  }
  const shift = direction * range.step
  const next =
    range.unit === 'daily' ? dailyEnergyInput(monthlyEnergyInput(current) + shift) : current + shift
  return String(Math.max(range.min, Math.min(range.max, next)))
}
