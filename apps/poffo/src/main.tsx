import 'virtual:uno.css'
import {isTauri} from '@tauri-apps/api/core'

if (['/admin', '/admin/'].includes(location.pathname) && !isTauri()) {
  await import('./admin')
} else if (location.pathname === '/' && !isTauri()) {
  await import('./landing')
} else {
  await import('./workspace-entry')
}
