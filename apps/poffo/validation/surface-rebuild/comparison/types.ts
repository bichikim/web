export type Values = Readonly<Record<string, number>>
export type View = 'face' | 'full' | 'sleeve'
export type Role = 'source' | 'target'
export interface Control {
  readonly target: string
  readonly source: string
  readonly scale: number
  readonly offset: number
  readonly parameter: {
    readonly id: string
    readonly name: string
    readonly defaultValue: number
    readonly minimum: number
    readonly maximum: number
  }
}
export interface Rendered {
  readonly status: 'rendered'
  readonly data: string | undefined
  readonly frames: readonly number[]
  readonly values: readonly Values[]
}
export interface Superseded {
  readonly status: 'superseded'
}
export type RenderResult = Rendered | Superseded
/** Player adapter capabilities; preparation returns a deferred, synchronous commit. */
export interface Model {
  frames(): number
  values(): Values
  apply(values: Values, view: View): void
  flush(): Promise<'applied' | 'superseded'>
  preparePhysics(enabled: boolean): Promise<() => void>
}
export interface Display {
  compose(view: View): void
  capture(): string
  pose(values: Values, physics: boolean): void
  playing(running: boolean): void
  physics(enabled: boolean): void
  view(view: View): void
}
export interface ComparisonController {
  readonly running: boolean
  readonly state: Values
  render(values?: Values, image?: boolean): Promise<RenderResult>
  setPhysics(enabled: boolean): Promise<RenderResult>
  setView(view: View): Promise<RenderResult>
  requestComposition(): void
  play(): void
  stop(): void
}
export interface CreateControllerOptions {
  /** Immutable model adapters; their owner disposes the underlying Players. */
  readonly models: readonly Model[]
  /** Parameter defaults and source mappings used by every pose. */
  readonly controls: readonly Control[]
  /** DOM adapter owning controls and the composited canvas. */
  readonly display: Display
  /** Browser animation scheduler; supplies a monotonic frame timestamp. */
  readonly schedule: (callback: (now: number) => void) => void
}
