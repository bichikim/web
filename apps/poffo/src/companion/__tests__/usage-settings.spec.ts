import {describe, expect, test} from 'vitest'
import {billablePoSubunits, formatPo} from '../usage-settings'

describe('billable PO', () => {
  test('should discard fractions of 0.01 PO after totaling the reply costs', () => {
    expect(billablePoSubunits(6000 + 6000)).toBe(10_000)
  })

  test.each([
    {charged: 0, cost: 9999},
    {charged: 10_000, cost: 10_000},
    {charged: 470_000, cost: 478_000},
  ])('should debit $charged subunits for a reply costing $cost', ({charged, cost}) => {
    expect(billablePoSubunits(cost)).toBe(charged)
  })
})

describe('displayed PO', () => {
  test.each([
    {amount: 0, display: '0.00 PO'},
    {amount: 4999.53, display: '4,999.53 PO'},
    {amount: 5000, display: '5,000.00 PO'},
  ])('should display $amount as $display', ({amount, display}) => {
    expect(formatPo(amount)).toBe(display)
  })
})
