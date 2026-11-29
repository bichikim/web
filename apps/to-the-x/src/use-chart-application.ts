import {Application} from 'pixi.js'
import {type Accessor, createSignal, onSettled} from 'solid-js'
export interface UseChartApplicationProps {
  /** Mounted canvas host; ownership stays with the component. */
  readonly element: Accessor<HTMLDivElement | undefined>
  /** Reprojects the scene after renderer initialization or a host resize. */
  readonly onResize: () => void
}
/** Owns the renderer and observer lifecycle without a continuous render loop. */
export const useChartApplication = (props: UseChartApplicationProps) => {
  const [application, setApplication] = createSignal<Application>()
  const [error, setError] = createSignal('')
  let disposed = false
  onSettled(() => {
    const host = props.element()
    if (host === undefined) {
      return
    }
    const app = new Application()
    // Other chart views can still be using Pixi's shared resources.
    const destroy = () => app.destroy({removeView: true}, {children: true})
    const observer = new ResizeObserver(props.onResize)
    observer.observe(host)
    let initialized = false
    app
      .init({
        antialias: true,
        autoDensity: true,
        autoStart: false,
        backgroundAlpha: 0,
        height: host.clientHeight,
        preference: 'webgl',
        resolution: Math.min(window.devicePixelRatio, 2),
        width: host.clientWidth,
      })
      .then(() => {
        if (disposed) {
          destroy()
          return
        }
        initialized = true
        app.canvas.setAttribute('aria-hidden', 'true')
        host.appendChild(app.canvas)
        setApplication(app)
        props.onResize()
      })
      .catch(() => {
        if (!disposed) {
          setError('지도 렌더링 오류')
        }
      })
    return () => {
      disposed = true
      observer.disconnect()
      if (initialized) {
        destroy()
      }
    }
  })
  return {application, error}
}
