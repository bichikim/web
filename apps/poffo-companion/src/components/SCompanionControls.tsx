import {
  type ComponentProps,
  createEffect,
  createSignal,
  type JSX,
  Match,
  on,
  Show,
  Switch,
} from 'solid-js'
import {SAccountPanel} from './account/SAccountPanel'
import {SCameraRecovery} from './camera/SCameraRecovery'
import type {useCompanionTracking} from './camera/use-companion-tracking'
import {SConversationRoomMenu} from './conversation/SConversationRoomMenu'
import {SCompanionSettings} from './SCompanionSettings'
import {SGazeCalibration} from './settings/SGazeCalibration'
import {usesCamera} from '../features/character-view/camera-tracking'

interface SCompanionControlsProps extends Omit<
  ComponentProps<typeof SCompanionSettings>,
  'calibrating' | 'cameraError' | 'onCalibrationStart' | 'onClose' | 'onRecoverCamera'
> {
  readonly account: ComponentProps<typeof SAccountPanel>['account']
  readonly accountOpen: boolean
  readonly gaze: ReturnType<typeof useCompanionTracking>
  readonly onAccountOpenChange: (open: boolean) => void
  readonly onSessionChange: () => void
  readonly onCreateRoom: ComponentProps<typeof SConversationRoomMenu>['onCreate']
  readonly onSelectRoom: ComponentProps<typeof SConversationRoomMenu>['onSelect']
  readonly replyPending: boolean
  readonly roomChangeDisabled: boolean
  readonly rooms: ComponentProps<typeof SConversationRoomMenu>['rooms']
}

interface StageButtonProps {
  readonly children: JSX.Element
  readonly label: string
  readonly onClick: () => void
}

const StageButton = (props: StageButtonProps) => (
  <button
    aria-haspopup="dialog"
    aria-label={props.label}
    data-backdrop-glass
    class="companion-stage-button"
    onClick={() => props.onClick()}
    type="button"
  >
    {props.children}
  </button>
)

const SSettingsIcon = () => (
  <svg
    aria-hidden="true"
    class="h-5 w-5 fill-none stroke-current stroke-2 [stroke-linecap:round] [stroke-linejoin:round]"
    viewBox="0 0 24 24"
  >
    <path
      d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 0 0 2.573 1.066
  c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 0 0 1.065 2.572
  c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 0 0-1.066 2.573
  c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 0 0-2.572 1.065
  c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 0 0-2.573-1.066
  c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 0 0-1.065-2.572
  c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 0 0 1.066-2.573
  c-.94-1.543.826-3.31 2.37-2.37c1 .608 2.296.07 2.572-1.065Z"
    />
    <circle cx="12" cy="12" r="3" />
  </svg>
)

interface StageGazeProps {
  readonly gaze: ReturnType<typeof useCompanionTracking>
  readonly showRecovery: boolean
}

const SStageGaze = (props: StageGazeProps) => {
  const enabled = () => usesCamera(props.gaze.mode())
  return (
    <>
      <button
        type="button"
        aria-label="시선 추적"
        aria-pressed={enabled()}
        data-backdrop-glass
        class="companion-stage-button aria-pressed:text-ui-on-primary"
        onClick={() => props.gaze.toggleCamera()}
      >
        <svg
          aria-hidden="true"
          class="h-5 w-5 fill-none stroke-current [stroke-width:1.75]
            [stroke-linecap:round] [stroke-linejoin:round]"
          viewBox="0 0 24 24"
        >
          <path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6S2 12 2 12Z" />
          <circle cx="12" cy="12" r="2.5" />
          <Show when={!enabled()}>
            <path d="m3 3 18 18" />
          </Show>
        </svg>
      </button>
      <Show when={enabled() && props.showRecovery && props.gaze.cameraError()}>
        {(error) => (
          <div class="absolute right-0 top-[calc(100%+0.5rem)] w-max max-w-[calc(100dvw-2rem)]">
            <SCameraRecovery
              action={error().action}
              message={error().message}
              onRecover={props.gaze.recoverCamera}
            />
          </div>
        )}
      </Show>
    </>
  )
}

type Panel = 'account' | 'settings'
const CALIBRATION_DIALOG = [
  'mx-auto mb-0 mt-auto bottom-0 top-auto max-h-[55dvh] overflow-y-auto overscroll-contain',
  'rounded-t-2xl rounded-b-none backdrop:bg-transparent',
].join(' ')

export const SCompanionControls = (props: SCompanionControlsProps) => {
  const [dialog, setDialog] = createSignal<HTMLDialogElement | null>(null)
  const [panel, setPanel] = createSignal<Panel>()
  const open = (next: Panel) => {
    if (next === 'settings') {
      props.frameRate.refresh()
    }
    setPanel(next)
    props.onAccountOpenChange(next === 'account')
    dialog()?.showModal()
  }
  const clear = () => {
    setPanel(undefined)
    props.gaze.cancelCalibration()
    props.onAccountOpenChange(false)
  }
  const close = () => {
    dialog()?.close()
    clear()
  }
  const calibration = () => {
    const value = props.gaze.calibration()
    const mode = props.gaze.mode()
    return value !== undefined && panel() === 'settings' && usesCamera(mode)
      ? {mode, value}
      : undefined
  }
  const calibrating = () => calibration() !== undefined
  const handleCancel = (event: Event) => {
    event.preventDefault()
    if (calibrating()) {
      props.gaze.cancelCalibration()
    } else {
      close()
    }
  }
  createEffect(
    on(
      () => props.accountOpen,
      (requested) => {
        if (requested && panel() !== 'account') {
          props.gaze.cancelCalibration()
          open('account')
        }
      },
    ),
  )
  return (
    <>
      <div
        class="absolute right-[calc(env(safe-area-inset-right)+1rem)]
        top-[calc(env(safe-area-inset-top)+0.75rem)] flex items-center gap-2"
        classList={{invisible: calibrating()}}
      >
        <StageButton label="계정" onClick={() => open('account')}>
          <span aria-hidden="true" class="relative block h-5 w-5">
            <span
              class="absolute left-1/2 top-0.5 box-border h-2 w-2 -translate-x-1/2
              rounded-full border-2 border-solid border-current"
            />
            <span
              class="absolute bottom-0.5 left-0.5 right-0.5 box-border h-2
              rounded-t-full rounded-b-sm border-2 border-solid border-current"
            />
          </span>
        </StageButton>
        <SConversationRoomMenu
          available={props.account.state().status === 'signed-in'}
          disabled={props.roomChangeDisabled}
          rooms={props.rooms}
          onLogin={() => open('account')}
          onCreate={props.onCreateRoom}
          onSelect={props.onSelectRoom}
        />
        <SStageGaze gaze={props.gaze} showRecovery={panel() === undefined} />
        <StageButton label="설정" onClick={() => open('settings')}>
          <SSettingsIcon />
        </StageButton>
      </div>
      <dialog
        ref={setDialog}
        data-backdrop-glass
        class="companion-dialog-glass w-[calc(100%-1.5rem)] max-w-md border border-solid border-ui-line p-0
          text-ui-text [font-family:system-ui,sans-serif]"
        classList={{
          [CALIBRATION_DIALOG]: calibrating(),
          'm-auto overflow-hidden rounded-2xl backdrop:bg-[var(--companion-stage-dialog-scrim)]':
            !calibrating(),
        }}
        onCancel={handleCancel}
        onClose={(event) => {
          if (!event.currentTarget.open && panel() !== undefined) {
            clear()
          }
        }}
        aria-label={calibrating() ? '시선 보정' : panel() === 'account' ? '계정' : '설정'}
      >
        <Switch>
          <Match when={panel() === 'account'}>
            <SAccountPanel
              account={props.account}
              onClose={close}
              onSessionChange={props.onSessionChange}
              replyPending={props.replyPending}
            />
          </Match>
          <Match when={panel() === 'settings'}>
            <div hidden={calibrating()}>
              <SCompanionSettings
                background={props.background}
                calibrating={calibrating()}
                cameraError={props.gaze.cameraError()}
                frameRate={props.frameRate}
                library={props.library}
                motions={props.motions}
                onCalibrationStart={props.gaze.startCalibration}
                onClose={close}
                onRecoverCamera={props.gaze.recoverCamera}
                source={props.source}
                theme={props.theme}
                widget={props.widget}
              />
            </div>
            <Show when={calibration()}>
              {(draft) => (
                <SGazeCalibration
                  cameraError={props.gaze.cameraError()}
                  face={props.gaze.face}
                  mode={draft().mode}
                  value={draft().value}
                  onCancel={props.gaze.cancelCalibration}
                  onChange={props.gaze.setCalibration}
                  onRecoverCamera={props.gaze.recoverCamera}
                  onSave={props.gaze.saveCalibration}
                />
              )}
            </Show>
          </Match>
        </Switch>
      </dialog>
    </>
  )
}
