import {query, revalidate} from '@solidjs/router'
import {createContext, createSignal, type JSX, onCleanup, onMount, useContext} from 'solid-js'
import {subscribeWebSessionUnauthorized} from '../http-client'

import {accountSessionQuery, tossSessionQuery} from '../user-auth/session-query'
import {type AuthController, createAuthenticationController} from './controller'
import type {AuthenticatedSession} from './machine'
import {subscribeWebAccountSignedOut} from './web-sign-out'

export interface AuthProviderProps {
  readonly children?: JSX.Element
}

const AuthContext = createContext<AuthController>()

export const AuthProvider = (props: AuthProviderProps) => {
  const isAppsInToss = import.meta.env.VITE_POMO_IS_APPS_IN_TOSS === 'true'
  const [webSessionRevision, setWebSessionRevision] = createSignal(0)
  const loadSession = async (): Promise<AuthenticatedSession | null> => {
    if (isAppsInToss) {
      return (await tossSessionQuery()) ? {kind: 'authenticated', provider: 'toss'} : null
    }

    webSessionRevision()
    const accountSession = await accountSessionQuery()
    return accountSession === null
      ? null
      : {email: accountSession.email, kind: 'authenticated', provider: 'email'}
  }
  const controller = createAuthenticationController({loadSession})
  onMount(() => {
    if (isAppsInToss) {
      return
    }

    let checkingSession = false
    const finishCheck = () => {
      checkingSession = false
    }
    // 라우터가 같은 밀리초를 재검증 값으로 쓰더라도 세션을 다시 읽는다.
    const refreshWebSession = () => setWebSessionRevision((revision) => revision + 1)
    onCleanup(
      subscribeWebAccountSignedOut(() => {
        query.set(accountSessionQuery.keyFor(), null)
        refreshWebSession()
      }),
    )
    onCleanup(
      subscribeWebSessionUnauthorized(() => {
        if (checkingSession || controller.session() === null) {
          return
        }

        checkingSession = true
        const invalidation = revalidate(accountSessionQuery.key)
        refreshWebSession()
        Promise.allSettled([invalidation, accountSessionQuery()]).then(finishCheck)
      }),
    )
  })

  return <AuthContext.Provider value={controller}>{props.children}</AuthContext.Provider>
}

export const useAuth = () => {
  const context = useContext(AuthContext)

  if (context === undefined) {
    throw new Error('useAuth must be used inside AuthProvider.')
  }

  return context
}
