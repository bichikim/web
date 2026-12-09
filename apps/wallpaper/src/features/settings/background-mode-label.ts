import type {WallpaperContent} from '@winter-love/wallpaper/settings/model'
import {text} from '../localization'

export const backgroundModeLabel = (mode: WallpaperContent['mode']): string => {
  switch (mode) {
    case 'none':
      return text('사용 안 함')
    case 'album':
      return text('앨범')
    case 'puppet':
      return 'Poffo'
    case 'website':
      return text('웹사이트')
  }
}
