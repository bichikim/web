import {subscribeEvent} from 'src/utils/subscribe-event'

const webAccountSessionEvents = new EventTarget()
const WEB_ACCOUNT_SIGNED_OUT = 'web-account-signed-out'

export const subscribeWebAccountSignedOut = (listener: () => void) =>
  subscribeEvent(webAccountSessionEvents, WEB_ACCOUNT_SIGNED_OUT, listener)

export const publishWebAccountSignedOut = (): void => {
  webAccountSessionEvents.dispatchEvent(new Event(WEB_ACCOUNT_SIGNED_OUT))
}
