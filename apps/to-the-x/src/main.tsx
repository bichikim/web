import {render} from '@solidjs/web'
import 'virtual:uno.css'
import {App} from './App'
import {restoreTheme} from './theme/theme'
const root = document.getElementById('root')
if (root !== null) {
  restoreTheme()
  render(() => <App />, root)
}
