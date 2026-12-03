import {Graphics} from 'pixi.js'
import {themeColorNumber} from '../theme/theme'

const THICKNESS_PIXELS = 1.5
const GAP_PIXELS = 5

/** Draws a selection boundary around chart geometry using CSS pixels for its gap and stroke. */
export class ChartSelectionOutline extends Graphics {
  private screenScale = 0
  private readonly color: number

  constructor(
    mobility: 'fixed' | 'mobile',
    private readonly trace: (outline: Graphics, offset: number) => void,
    private readonly gapPixels = GAP_PIXELS,
  ) {
    super({eventMode: 'none', label: 'selection-outline'})
    this.color = themeColorNumber(mobility === 'mobile' ? 'signal' : 'amber')
  }

  updateScale(screenScale: number): void {
    if (screenScale <= 0 || screenScale === this.screenScale) {
      return
    }
    this.screenScale = screenScale
    const width = THICKNESS_PIXELS / screenScale
    this.clear()
    this.trace(this, this.gapPixels / screenScale + width / 2)
    this.stroke({color: this.color, width})
  }
}
