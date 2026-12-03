import {describe, expect, it} from 'vitest'
import {menuIndex} from '../menu-index'
const desktop = [
  {left: 0, top: 20, width: 100},
  {left: 104, top: 20, width: 100},
  {left: 208, top: 20, width: 100},
  {left: 0, top: 52, width: 100},
  {left: 104, top: 52, width: 100},
  {left: 0, top: 112, width: 100},
  {left: 104, top: 112, width: 100},
  {left: 208, top: 112, width: 100},
]
describe('menuIndex', () => {
  it('should move horizontally within a row and vertically to the nearest column across groups', () => {
    expect(menuIndex(desktop, 0, 'ArrowRight')).toBe(1)
    expect(menuIndex(desktop, 1, 'ArrowLeft')).toBe(0)
    expect(menuIndex(desktop, 1, 'ArrowDown')).toBe(4)
    expect(menuIndex(desktop, 4, 'ArrowDown')).toBe(6)
    expect(menuIndex(desktop, 6, 'ArrowUp')).toBe(4)
    expect(menuIndex(desktop, 2, 'ArrowDown')).toBe(4)
  })
  it('should keep the selection at edges and ignore non-navigation keys', () => {
    expect(menuIndex(desktop, 0, 'ArrowLeft')).toBe(0)
    expect(menuIndex(desktop, 2, 'ArrowRight')).toBe(2)
    expect(menuIndex(desktop, 0, 'ArrowUp')).toBe(0)
    expect(menuIndex(desktop, 7, 'ArrowDown')).toBe(7)
    expect(menuIndex(desktop, 0, 'Tab')).toBeNull()
    expect(menuIndex([], 0, 'ArrowDown')).toBeNull()
  })
  it('should follow a two-column mobile layout rather than fixed desktop columns', () => {
    const mobile = desktop.map((item, index) => ({
      ...item,
      left: (index % 2) * 104,
      top: Math.floor(index / 2) * 32,
    }))
    expect(menuIndex(mobile, 1, 'ArrowDown')).toBe(3)
    expect(menuIndex(mobile, 2, 'ArrowRight')).toBe(3)
  })
})
