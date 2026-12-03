import {createSignal, onCleanup} from 'solid-js'
import {parseAppPage} from './app-page'
import {encyclopediaHref} from './components/encyclopedia-location'
const readPage = () => {
  const {hash} = globalThis.location
  const page = parseAppPage(hash)
  if (
    page.kind === 'encyclopedia' &&
    (hash.split(/[/?]/u)[1] === 'facilities' ||
      [
        '#/encyclopedia/colony/regeneration',
        '#/encyclopedia/colony/cycles',
        '#/encyclopedia/colony/water',
      ].includes(hash.split('?')[0]))
  ) {
    globalThis.history.replaceState(globalThis.history.state, '', encyclopediaHref(page.location))
  }
  return page
}
export const useAppPage = () => {
  const [page, setPage] = createSignal(readPage())
  const handleChange = () => setPage(readPage())
  globalThis.addEventListener('hashchange', handleChange)
  onCleanup(() => globalThis.removeEventListener('hashchange', handleChange))
  return page
}
