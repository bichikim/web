import {usePDisplayPreferences} from 'src/features/focus-room-display-preferences'

import * as m from '@paraglide/message'
import {createEffect, createSignal, Show} from 'solid-js'
import {
  createDesktopContentSurfaceSynchronizer,
  getDesktopErrorMessage,
} from 'src/features/desktop-mode'

import {SceneToolbar} from '../p-studio/Toolbar'
import {DesktopSurfaceFrame} from './Frame'
import {useDesktopSettingsState} from './use-settings-state'

export const DesktopSettings = () => {
  const settings = useDesktopSettingsState({isHandoffOwner: true})
  const [surfaceError, setSurfaceError] = createSignal<string | null>(null)
  let synchronizeSurfaces: ReturnType<typeof createDesktopContentSurfaceSynchronizer> | undefined
  const synchronizeSavedVisibility = () => {
    if (synchronizeSurfaces === undefined) {
      return
    }
    setSurfaceError(null)
    synchronizeSurfaces(
      () => settings.desktopMode.mode() === 'desktop' && !settings.desktopMode.isChanging(),
    ).then(
      () => setSurfaceError(null),
      (error: unknown) => {
        console.error('Failed to synchronize desktop content windows', error)
        setSurfaceError(getDesktopErrorMessage(error))
      },
    )
  }
  const displayPreferences = usePDisplayPreferences(synchronizeSavedVisibility)
  createEffect(() => {
    if (!displayPreferences.isReady() || settings.desktopMode.isChanging()) {
      return
    }
    const visibility = {
      playerVisible: displayPreferences.playerVisible(),
      pomodoroVisible: displayPreferences.pomodoroVisible(),
    }
    if (synchronizeSurfaces === undefined) {
      synchronizeSurfaces = createDesktopContentSurfaceSynchronizer(visibility)
    } else {
      synchronizeSavedVisibility()
    }
  })

  return (
    <DesktopSurfaceFrame
      accessibleLabel={m.desktop_settings_label()}
      class="w-max"
      isVisible={settings.desktopMode.mode() === 'desktop'}
      title={m.desktop_settings_title()}
    >
      <Show when={displayPreferences.isReady()}>
        <SceneToolbar
          activity={settings.activity()}
          background={settings.background}
          canUseGyroscope={settings.canUseGyroscope()}
          desktopMode={settings.desktopMode.mode()}
          desktopModeError={settings.desktopMode.error() ?? surfaceError()}
          gaze={settings.gaze()}
          isDesktopModeChanging={settings.desktopMode.isChanging()}
          isSceneTransitioning={false}
          layout="surface"
          memoryAssistVisible={displayPreferences.memoryAssistVisible()}
          motionInput={settings.motionInput()}
          motionMode={settings.motionMode()}
          onActivityChange={settings.onActivityChange}
          onDesktopModeChange={settings.desktopMode.onModeChange}
          onFeatureRequestVisibleChange={displayPreferences.onFeatureRequestVisibleChange}
          onGazeChange={settings.onGazeChange}
          onMemoryAssistVisibleChange={displayPreferences.onMemoryAssistVisibleChange}
          onMotionInputChange={settings.onMotionInputChange}
          onMotionModeChange={settings.onMotionModeChange}
          onPlayerVisibleChange={displayPreferences.onPlayerVisibleChange}
          onPomodoroVisibleChange={displayPreferences.onPomodoroVisibleChange}
          onSceneStyleChange={settings.onSceneStyleChange}
          onScreenSaverDelayChange={settings.onScreenSaverDelayChange}
          onTimeModeChange={settings.onTimeModeChange}
          onToolsButtonVisibleChange={displayPreferences.onToolsButtonVisibleChange}
          onWeatherEnabledChange={settings.onWeatherEnabledChange}
          onWeatherLocationChange={settings.onWeatherLocationChange}
          onWeatherSceneModeChange={settings.onWeatherSceneModeChange}
          featureRequestVisible={displayPreferences.featureRequestVisible()}
          playerVisible={displayPreferences.playerVisible()}
          pomodoroVisible={displayPreferences.pomodoroVisible()}
          sceneStyle={settings.sceneStyle()}
          screenSaverDelay={settings.screenSaverDelay()}
          timeMode={settings.timeMode()}
          toolsButtonVisible={displayPreferences.toolsButtonVisible()}
          weatherEnabled={settings.weather.enabled()}
          weatherLocation={settings.weather.location()}
          weatherSceneMode={settings.weather.sceneMode()}
          weatherState={settings.weather.state()}
        />
      </Show>
    </DesktopSurfaceFrame>
  )
}
