import {type Accessor, createEffect, createMemo, onCleanup, untrack} from 'solid-js'
import {galaxyCatalog} from './game/generation/galaxy'
import {type ChartOptions, drawChart, type RenderedChart} from './rendering/chart'
import {MAP_FRAME} from './rendering/navigation-camera'
import {createStarField} from './rendering/star-field'
import {useChartApplication} from './use-chart-application'
import {themeOverrides} from './theme/theme'
import type {CameraView} from './use-chart-camera'
import type {Ticker} from 'pixi.js'
export interface UseChartSceneProps {
  /** Mounted canvas host; DOM ownership stays with the component. */
  readonly element: Accessor<HTMLDivElement | undefined>
  /** Current chart content and selection callbacks. */
  readonly options: Accessor<ChartOptions>
  /** Current camera in common galaxy coordinates. */
  readonly camera: Accessor<CameraView>
  readonly onHomeRuptureEnd?: () => void
  /** Provides visible scene geometry and the short edge in unscaled chart coordinates. */
  readonly onViewport?: (chart: RenderedChart, shortEdge: number) => void
}
/** Owns scene replacement, static GPU resources and event-driven camera projection. */
export const useChartScene = (props: UseChartSceneProps) => {
  const catalog = createMemo(() => galaxyCatalog(props.options().state))
  const starField = createMemo(() => {
    const field = createStarField(catalog())
    onCleanup(field.destroy)
    return field
  })
  const {application, error} = useChartApplication({
    element: props.element,
    onResize: () => resize(),
  })
  let rendered: RenderedChart | undefined
  let runFrame: ((delta: number) => void) | undefined
  let ruptureElapsed = 0
  const finishHiddenRupture = () => {
    if (untrack(props.options).homeRupture) {
      props.onHomeRuptureEnd?.()
    }
  }
  createEffect(
    () => Boolean(error() && props.options().homeRupture),
    (hidden) => {
      if (hidden) {
        props.onHomeRuptureEnd?.()
      }
    },
  )
  const resize = () => {
    const app = untrack(application)
    const host = untrack(props.element)
    if (app === undefined || host === undefined) {
      return
    }
    const width = host.clientWidth
    const height = host.clientHeight
    if (width <= 0 || height <= 0) {
      finishHiddenRupture()
      return
    }
    if (app.screen.width !== width || app.screen.height !== height) {
      app.renderer.resize(width, height)
    }
    const fit = Math.min(width / MAP_FRAME.width, height / MAP_FRAME.height)
    if (rendered !== undefined) {
      const scene = rendered
      untrack(() => props.onViewport?.(scene, Math.min(width, height) / fit))
    }
    const view = untrack(props.camera)
    app.stage.scale.set(fit)
    app.stage.position.set(
      width / 2 - (MAP_FRAME.width / 2) * fit,
      height / 2 - (MAP_FRAME.height / 2) * fit,
    )
    untrack(starField).updateCamera(view, width, height, fit)
    rendered?.updateViewport({fit, height, view, width})
    runFrame?.(0)
  }
  createEffect(
    () => {
      const app = application()
      return app === undefined
        ? undefined
        : {app, field: starField(), options: props.options(), palette: themeOverrides()}
    },
    (input) => {
      if (input === undefined) {
        return
      }
      const {app, field, options} = input
      if (!options.homeRupture) {
        ruptureElapsed = 0
      }
      const playRupture =
        options.homeRupture && !globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      field.scene.removeFromParent()
      const scene = untrack(() =>
        drawChart(
          {
            ...options,
            homeRupture: playRupture,
            onHover: (id) => {
              options.onHover?.(id)
              app.render()
            },
          },
          field,
          app.renderer,
        ),
      )
      for (const child of app.stage.removeChildren()) {
        child.destroy({children: true})
      }
      rendered = scene
      app.stage.addChild(scene.scene)
      const paintFrame = (delta: number) => {
        ruptureElapsed += options.homeRupture ? delta : 0
        const flowing = scene.animate(delta)
        const rupturing = playRupture && scene.paintRupture?.(ruptureElapsed)
        const moving = flowing || rupturing
        if (!moving) {
          app.stop()
        } else if (delta === 0) {
          app.start()
        }
        if (delta === 0 || !moving) {
          app.render()
        }
        if (options.homeRupture && !rupturing) {
          props.onHomeRuptureEnd?.()
        }
      }
      runFrame = paintFrame
      const handleFrame = (ticker: Ticker) => paintFrame(ticker.deltaMS)
      app.ticker.add(handleFrame)
      resize()
      return () => {
        app.ticker.remove(handleFrame)
        app.stop()
      }
    },
  )
  createEffect(() => [props.camera(), application()], resize)
  return {error}
}
