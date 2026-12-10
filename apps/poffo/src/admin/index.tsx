import {render} from '@solidjs/web'
import {SAdminPage} from './SAdminPage'

const root = document.getElementById('root')
if (root !== null) {
  document.title = 'Poffo 관리자'
  document.documentElement.classList.remove('puppet-demo')
  render(() => <SAdminPage />, root)
}
