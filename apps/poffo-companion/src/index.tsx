import {render} from 'solid-js/web'
import {SCompanion} from './components/SCompanion'
import 'virtual:uno.css'

const root = document.getElementById('root')
if (root !== null) {
  render(() => <SCompanion />, root)
}
