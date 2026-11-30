import 'virtual:uno.css'
import {isTauri} from '@tauri-apps/api/core'

if (location.pathname === '/' && !isTauri()) {
  await import('./landing')
} else {
  await import('./workspace-entry')
}
