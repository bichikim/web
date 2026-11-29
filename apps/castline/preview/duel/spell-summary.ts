import {baseHitHp, ELEMENT_NAMES, type Spell} from './catalog'
import {type Element, type Size} from './types'

const sizeNames: Readonly<Record<Size, string>> = {
  huge: '매우 거대',
  large: '큼',
  medium: '중간',
  small: '작음',
}

const casting = (type: string | null | undefined): string =>
  type === 'casting' ? '캐스팅' : '즉시'

export function spellSummary(spell: Spell): string {
  if (spell.sizes?.length && spell.stats) {
    return spell.sizes
      .map((size) => {
        const stats = spell.stats?.[size]
        if (stats === undefined) {
          return sizeNames[size]
        }
        return [
          `${sizeNames[size]} (${size})`,
          `마나 ${stats.manaCost}`,
          casting(stats.castType ?? spell.castType),
          ...(stats.baseDamage === undefined ? [] : [`기본 피해 ${stats.baseDamage}`]),
        ].join(' · ')
      })
      .join(' / ')
  }
  if (spell.manaCostByElement) {
    const costs = Object.entries(spell.manaCostByElement).map(
      ([element, cost]) => `${ELEMENT_NAMES[element as Element]} 마나 ${cost}`,
    )
    return `${casting(spell.castType)} · ${costs.join(' + ')}`
  }
  const mana = spell.id === 'consume' ? '마나 ⌊대상의 현재 HP / 20⌋' : `마나 ${spell.manaCost}`
  const hp = baseHitHp(spell)
  const damage = typeof hp === 'number' && hp < 0 ? ` · 기본 피해 ${-hp}` : ''
  return `${casting(spell.castType)} · ${mana}${damage}`
}
