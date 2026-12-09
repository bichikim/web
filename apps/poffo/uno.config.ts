import {headerShortcuts} from './uno/shortcuts/header'
import {defineConfig} from 'unocss'
import puppet from '@winter-love/puppet/uno'
import {poffoColorPreflight, poffoColors} from '@winter-love/puppet/uno/poffo-theme'
import {runtimeShortcuts, viewerShortcuts} from './uno/shortcuts/viewer'
import {converterShortcuts} from './uno/shortcuts/converter'
import {colorThemeShortcuts} from './uno/shortcuts/color-theme'
import {adminShortcuts} from './uno/shortcuts/admin'

const shortcuts = {
  ...adminShortcuts,
  ...headerShortcuts,
  ...runtimeShortcuts,
  ...viewerShortcuts,
  ...converterShortcuts,
  ...colorThemeShortcuts,
}

export default defineConfig({
  ...puppet,
  preflights: [
    ...(puppet.preflights ?? []),
    {getCSS: poffoColorPreflight('.admin-theme')},
    {
      getCSS: () =>
        '.puppet-editor .toolbar-menu-trigger[data-tooltip-active] {' +
        'anchor-name: --toolbar-menu, var(--editor-tooltip-anchor); }',
    },
  ],
  safelist: [...(puppet.safelist ?? []), ...Object.keys(shortcuts)],
  shortcuts: {...puppet.shortcuts, ...shortcuts},
  theme: {...puppet.theme, colors: poffoColors},
})
