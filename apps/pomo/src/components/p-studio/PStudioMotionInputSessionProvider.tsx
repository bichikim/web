import {
  type Accessor,
  createContext,
  createMemo,
  createSignal,
  type JSX,
  type Setter,
  useContext,
} from 'solid-js'

import type {PSceneMotionInput, PSceneMotionMode} from '../../features/focus-room-animation'

interface PStudioMotionInputSession {
  readonly motionInput: Accessor<PSceneMotionInput | undefined>
  readonly motionMode: Accessor<PSceneMotionMode>
  readonly setMotionInput: Setter<PSceneMotionInput | undefined>
  readonly setMotionMode: Setter<PSceneMotionMode>
}

interface PStudioMotionInputSessionProviderProps {
  readonly children?: JSX.Element
}

const PStudioMotionInputSessionContext = createContext<PStudioMotionInputSession>()

export const PStudioMotionInputSessionProvider = (
  props: PStudioMotionInputSessionProviderProps,
) => {
  const [motionInput, setMotionInput] = createSignal<PSceneMotionInput | undefined>()
  const [motionMode, setMotionMode] = createSignal<PSceneMotionMode>('depth')

  return (
    <PStudioMotionInputSessionContext.Provider
      value={{motionInput, motionMode, setMotionInput, setMotionMode}}
    >
      {props.children}
    </PStudioMotionInputSessionContext.Provider>
  )
}

export const usePStudioMotionInputSession = () => useContext(PStudioMotionInputSessionContext)

export const usePStudioMotionInput = () => {
  const motionInputSession = usePStudioMotionInputSession()
  const [localMotionInput, setLocalMotionInput] = createSignal<PSceneMotionInput>('drag')
  const motionInput = createMemo(() => motionInputSession?.motionInput() ?? localMotionInput())
  const setMotionInput = (value: PSceneMotionInput) => {
    setLocalMotionInput(value)
    motionInputSession?.setMotionInput(value)
  }

  const [localMotionMode, setLocalMotionMode] = createSignal<PSceneMotionMode>('depth')
  return {
    motionInput,
    motionInputSession,
    motionMode: motionInputSession?.motionMode ?? localMotionMode,
    setMotionInput,
    setMotionMode: motionInputSession?.setMotionMode ?? setLocalMotionMode,
  }
}
