import {type Phase} from '../duel/types'

export type Drafts = Record<Phase, string>

export const quickReference = `각 단계에 최대 400자로 주문 여러 개를 입력할 수 있습니다. 전체 비용이 남은 마나 이내여야 합니다.
cast('fire-bolt', 'enemy'); cast('mana-spirit', 'self', 'left')
cast('meteor', 'enemy', 'center', 'overhead', 'large')
cast('fire-mana-spirit', 'self', 'left', 'medium')
cast('consume', unit.id)
cast('wind-redirect', bolt.id, 'enemy')
cast('wind-redirect', meteor.id, {target: 'enemy', position: 'left'})
magic.guard() · magic.ward() · magic.hex('enemy')
magic.quickGuard() · magic.cancelCast() · magic.iceCover() · magic.prepareBarrier()
magic.arm('own-main-canceled', magic.manaRefund())
cast(magic.sequence(magic.projectile('fire'), magic.projectile('earth')), 'enemy')
cast(magic.modify(magic.projectile('fire'), 'pierce'), 'enemy')
cast(magic.frostField(), 'self')
cast(magic.summon('dragon'))
battle.self() · battle.enemy() · battle.summons('enemy') · battle.incomingProjectiles() · battle.ground()
변수, 타입 표기, 함수, if, for … of를 사용할 수 있습니다. 네트워크·DOM·외부 모듈 호출은 게임 API에 없습니다.`
