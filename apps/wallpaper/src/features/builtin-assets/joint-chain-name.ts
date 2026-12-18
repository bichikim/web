import {jointChainName as displayName} from '@winter-love/wallpaper/settings/builtin/joint-chain-name'
import {translate, translateLiteral} from '../localization/translate'
import type {InterfaceLanguage} from '../localization/types'

export const jointChainName = (
  chain: Parameters<typeof displayName>[0],
  language: InterfaceLanguage,
): string =>
  displayName(chain, {
    builtin: (name) => translateLiteral(language, name),
    numbered: (index) => translate(language, '연결 {value0}', {value0: index}),
  })
