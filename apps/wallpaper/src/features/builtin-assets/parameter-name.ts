import {parameterName as displayName} from '@winter-love/wallpaper/settings/builtin/parameter-name'
import {translateLiteral} from '../localization/translate'
import type {InterfaceLanguage} from '../localization/types'

export const parameterName = (
  parameter: Parameters<typeof displayName>[0],
  language: InterfaceLanguage,
): string => displayName(parameter, (name) => translateLiteral(language, name))
