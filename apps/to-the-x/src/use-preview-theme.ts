import type {Application, Container} from 'pixi.js'
import {type Accessor, createEffect} from 'solid-js'
import type {ThemePalette} from './theme/colors'

interface ThemedPreview {
  readonly scene: Container
  readonly recolor: (palette: ThemePalette) => void
}

interface PreviewThemeOptions {
  /** Mounted renderer owned by the preview component. */
  readonly application: Accessor<Application | undefined>
  /** Runs when repainting fails. Without a callback, the error propagates. */
  readonly onRenderError?: () => void
  /** Current resolved colors for the preview. */
  readonly palette: Accessor<ThemePalette>
  /** Current model, initialized by its owner with the latest palette. */
  readonly preview: Accessor<ThemedPreview | undefined>
}

export const usePreviewTheme = (options: PreviewThemeOptions) => {
  createEffect(
    () => [options.preview(), options.application(), options.palette()] as const,
    ([model, app, palette], previous) => {
      if (model === undefined || model.scene.destroyed || model !== previous?.[0]) {
        return
      }
      model.recolor(palette)
      if (app === undefined || app.screen.width === 0 || app.screen.height === 0) {
        return
      }
      try {
        app.render()
      } catch (error) {
        if (options.onRenderError === undefined) {
          throw error
        }
        options.onRenderError()
      }
    },
  )
}
