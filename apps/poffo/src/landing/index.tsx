import {render} from '@solidjs/web'
import {SPoffoLanding} from './SPoffoLanding'

const root = document.querySelector('#root')
if (!(root instanceof HTMLElement)) {
  throw new Error('Poffo root element was not found')
}

document.documentElement.classList.remove('puppet-demo')
render(() => <SPoffoLanding />, root)
