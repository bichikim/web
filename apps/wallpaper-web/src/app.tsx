import 'virtual:uno.css'
import {SWidgetPlayground} from './components/SWidgetPlayground'
import {startInitialCharacterDocument} from './features/character-preview/model'

if (!import.meta.env.SSR && globalThis.location?.pathname === '/') {
  startInitialCharacterDocument()
}

export default function App() {
  return <SWidgetPlayground />
}
