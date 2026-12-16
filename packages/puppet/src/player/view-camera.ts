export interface PlayerViewCamera {
  /** In fit space, x and y pan in CSS pixels and zoom multiplies the fit around the viewport center. */
  readonly relativeTo?: 'fit'
  /** Document-space left edge by default, or horizontal pan in fit space. */
  readonly x: number
  /** Document-space top edge by default, or vertical pan in fit space. */
  readonly y: number
  /** CSS pixels per document unit by default, or a fit multiplier in fit space. */
  readonly zoom: number
}
