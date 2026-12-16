import {render} from 'solid-js/web'
import {SCompanion} from './components/SCompanion'
import 'virtual:uno.css'

const root = document.getElementById('root')
if (root !== null) {
  render(() => <SCompanion />, root)
  globalThis.caches?.delete('zonos3-web-models-v6').catch((cause: unknown) => {
    console.warn('Cannot remove the retired voice model cache', cause)
  })
}
