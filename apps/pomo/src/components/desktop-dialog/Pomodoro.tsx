import * as m from '@paraglide/message'

import {usePSceneStyle} from '../../features/focus-room-animation'
import {useDesktopSceneSettingsListener} from '../../features/desktop-mode'
import {closeDesktopDialog} from '../../features/desktop-mode/dialogs'
import {PPomodoro} from '../p-pomodoro/PPomodoro'
import {DesktopDialogFrame} from './Frame'

export const DesktopPomodoroDialog = () => {
  const sceneStyle = usePSceneStyle()
  useDesktopSceneSettingsListener({onSceneStyleChange: sceneStyle.onSceneStyleChange})

  return (
    <DesktopDialogFrame
      onClose={() => {
        closeDesktopDialog('pomodoro').catch((error: unknown) => {
          console.error('Failed to close the desktop Pomodoro dialog.', error)
        })
      }}
      title={m.pomodoro_title()}
    >
      <PPomodoro desktopDialog sceneStyle={sceneStyle.sceneStyle()} />
    </DesktopDialogFrame>
  )
}
