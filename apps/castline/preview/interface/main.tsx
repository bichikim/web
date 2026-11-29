import {render} from '@solidjs/web'
import '../theme.mjs'
import {SGame} from './SGame'

const root = document.querySelector('#app')
if (root) {
  render(() => <SGame />, root)
}
