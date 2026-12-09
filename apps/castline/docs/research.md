# 마법 결투와 스크립트 전투 조사

Castline의 결투 설계를 위해 제작사 자료, 게임 위키, 플레이 리뷰와 커뮤니티 전략 글을 확인했다. 플레이 경험은 글을 쓴 사람의 사례로 다룬다. 아래의 적용 판단과 수치는 Castline의 설계안이다. [결투 계획](./plan.md) · [마법 이펙트 제작 조사](./spell-effects.md)

## War of Wizards · 소환수가 상대의 행동을 바꾼다

- **확인한 규칙** — 실시간 VR 대결에서 룬을 그려 마법을 시전하고, 미니언을 보내 상대의 수정을 공략한다. 1대1 위키는 상대 마법사를 먼저 공격하는 방법과 소환수에 지원 주문을 써 전선을 미는 방법을 함께 설명한다. 기본 전략 문서는 소환수로 상대의 관심을 돌리는 활용도 소개한다. 드래곤 항목에는 시전자를 소모시키는 마나 흡수와 대응 주문 항목이 있다. [제작사 Steam 설명](https://store.steampowered.com/app/2009460/War_of_Wizards/) · [1대1 위키](https://warofwizards.wiki.gg/wiki/1v1) · [기본 전략 위키](https://warofwizards.wiki.gg/wiki/Basic) · [드래곤 위키](https://warofwizards.wiki.gg/wiki/Dragon)
- **플레이 경험** — Quest 리뷰는 팀 단위 판단과 시간 배분을 재미로 꼽고 게임 안 주문 안내를 언급한다. Reddit의 한 플레이어는 룬이 인식되지 않는 경우와 강한 주문을 연속으로 맞았을 때 대응하기 어려웠던 경험을 적었다. 같은 글의 댓글에는 각 주문에 대응법이 있다는 의견도 있다. [VRPUPU 플레이 리뷰](https://vrpupu.com/en/2026/02/war-of-wizards-review-meta-quest-vr-moba/) · [VRGaming 플레이어 토론](https://www.reddit.com/r/VRGaming/comments/1ifbpso/war_of_wizards_is_cool_but_its_got_a_lot_of_issues/)
- **Castline 적용** — 소환수에 체력과 행동 시점을 부여해 본체와 별도로 공격할 수 있는 위협으로 둔다. 드래곤의 체력과 다음 공격 시점, 결과 기록에 대응에 필요한 정보를 표시한다.

## Magicka · 원소 상성은 대상의 현재 상태에 따라 달라진다

- **확인한 규칙** — 원작 매뉴얼은 물이 대상을 적시고, 번개와 냉기가 젖은 대상에게 효과적이라고 설명한다. 이와 별개로 조합 단계에서는 물과 번개가 서로 상쇄된다. 커뮤니티 가이드에서는 같은 원소 조합을 밖으로 시전하면 돌벽, 자신에게 시전하면 돌 갑옷이 되는 사례를 확인할 수 있다. [공식 매뉴얼](https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/42910/manuals/Magicka%20manual%20body%20--%20English.pdf?t=1726497076) · [Steam 커뮤니티 전투 가이드](https://steamcommunity.com/sharedfiles/filedetails/?id=118999253)
- **플레이 경험** — GameSpot 리뷰는 조합을 시험하며 물 보호막 같은 결과를 발견하는 재미와, 상충하는 원소를 섞다가 자신에게 피해를 입는 경험을 함께 다뤘다. [GameSpot 플레이 리뷰](https://www.gamespot.com/reviews/magicka-review/1900-6297088/)
- **Castline 적용** — 시전 대상의 상태와 주문 구성 요소를 각각 읽을 수 있게 한다. 예를 들어 서리 장판이 만든 결빙을 전장에서 읽고, 상대도 남은 얼음을 후속 시전의 재료로 쓸 수 있다. 금지 조합은 시전 전에 알려 준다.

## Spellbreak · 남은 효과를 다음 주문이 바꾼다

- **확인한 규칙** — 개발사 패치 노트에는 냉기 궤적이 독성 불꽃을 끄고 불의 벽이 얼음 웅덩이를 증기로 바꾸는 상호작용이 기록돼 있다. 플레이 프리뷰에서는 바람 주문으로 만든 회오리를 독성으로 바꾸고 불로 폭발시키는 순서를 소개했다. [개발사 패치 노트](https://steamcommunity.com/app/1399780/announcements/?l=english) · [버전 2.1 원소 상호작용 위키](https://spellbreak.fandom.com/wiki/Spells_%26_Sorceries_%28Patch_2.1%29) · [Shacknews 플레이 프리뷰](https://www.shacknews.com/article/116604/spellbreak-hands-on-preview-battle-royale-with-a-magical-twist)
- **플레이 경험** — Steam 공지 댓글의 한 플레이어는 독 주문과 불 주문을 이어 큰 폭발을 만든 경험을 기억에 남는 조합으로 꼽았다. [Steam 플레이어 회고](https://steamcommunity.com/app/1399780/eventcomments/3436829654713273062?ctp=44)
- **Castline 적용** — 효과 간 상호작용은 적용 순서와 남은 상태를 기록한다. 결투에서도 주문이 칸의 상태를 바꾸므로, 화산 폭발의 용암처럼 즉시 피해 뒤에도 위협이 남는 주문에는 이후에 대응할 방법을 함께 둔다.

## Wizard101 · 싼 행동으로 버티며 큰 주문을 준비한다

- **확인한 규칙과 전략** — 공식 가이드에서 매 턴 얻는 PIP과 주문별 요구량을 확인했다. 공식 포럼의 플레이어는 비용이 낮은 보호막과 강화 주문으로 버티다가 큰 주문이나 치유를 쓰는 전략을 설명한다. 별도의 플레이 후기에서는 싼 공격이나 지속 피해로 보호막을 먼저 소진시키는 사례가 나온다. [공식 PIP 가이드](https://www.wizard101.com/w101playersguide/how-to-play6) · [공식 포럼 PvP 전략 글](https://www.wizard101.com/forum/player-vs-player/guide-to-effective-dueling-in-pvp-22560) · [플레이어 후기](https://www.reddit.com/r/Wizard101/comments/1qk3t8i/how_is_this_combat_so_fun/)
- **Castline 적용** — 값싼 상태 부여와 비싼 소환이 같은 턴의 방어 예산에 서로 다른 영향을 주도록 한다. 보호막 흡수량을 소모하게 해서 작은 선행 타격과 큰 후속 공격의 순서가 결과를 바꾸도록 한다.

## Your Only Move Is HUSTLE · 입력 시간을 열어 둔 동시 선택

- **확인한 규칙과 플레이 경험** — 개발자 게시판의 베타 안내에는 행동 선택 후 확정하는 조작과 결과를 시뮬레이션하는 예측 표시가 있다. PC Gamer는 양측 행동이 동시에 실행되며, 실제 격투 게임의 기술 선택과 대응 판단이 턴제에서도 남는다고 설명한다. 커뮤니티 가이드는 거리와 행동 가능 시점에 따라 공격·방어·이동의 가치가 달라지는 사례를 다룬다. [개발자 베타 안내](https://itch.io/t/2471192/how-to-play) · [PC Gamer 플레이 기사](https://www.pcgamer.com/this-turn-based-deconstruction-of-the-fighting-game-is-blowing-minds/) · [Steam 커뮤니티 전략 가이드](https://steamcommunity.com/sharedfiles/filedetails/?id=2939492418)
- **Castline 적용** — 각 시전 단계에서 양쪽 수를 먼저 확정한다. 메인 확정 뒤 즉시형 투사체를 발사하고 캐스팅 중인 주문의 단서를 보여 준다. 찰나에서 막기와 시전 방해를 처리하고, 이미 날아오던 투사체가 충돌한 뒤 캐스팅 완료 주문을 반영한다. 연습에서는 같은 단서에 다른 메인 주문을 넣고 반응 결과를 비교할 수 있다.

## Noita · 조합의 순서와 배울 수 있는 도구

- **확인한 규칙** — 섞지 않는 지팡이는 왼쪽부터 주문을 읽는다. 다중 시전이나 변형이 다음 주문을 끌어와 같은 시전에 포함할 수 있고, 어떤 변형이 어떤 투사체에 적용되는지는 묶인 방식에 따라 달라진다. [제작사 설명](https://noitagame.com/) · [Noita 지팡이 위키](https://noita.wiki.gg/wiki/Guide%3A_Wand_Mechanics)
- **플레이 경험** — GameSpot 리뷰는 지팡이 조합을 실험하는 재미를 짚는 동시에 조합 원리를 게임 안에서 배우기 어렵다고 평가했다. PC Gamer 리뷰는 변형을 잘못 붙여 자신에게 되돌아오는 사례를 소개한다. [GameSpot 플레이 리뷰](https://www.gamespot.com/reviews/noita-review/1900-6417589/) · [PC Gamer 플레이 리뷰](https://www.pcgamer.com/noita-review/)
- **Castline 적용** — 변형 대상과 연속 주문의 순서를 코드에 드러낸다. 단계별로 어떤 피해와 상태 변화가 일어났는지 로그를 남기고, 연습 화면에서 코드를 수정해 같은 상황을 다시 실행할 수 있게 한다.

## GLADIABOTS와 TIS-100 · 반복 판단과 코드 공간

- **확인한 규칙** — GLADIABOTS는 플레이어가 봇의 행동 규칙을 짜고 경기 결과를 보고 수정하는 게임이다. 개발사는 매 틱에 평가할 수 있는 노드 수에 CPU 한계가 있다고 설명했다. TIS-100의 커뮤니티 가이드는 실행 노드에서 명령 15개를 배분하는 방법을 다룬다. 두 사례는 반복 실행과 코드 공간의 제약을 각각 보여 준다. [GLADIABOTS 제작사 프레스킷](https://presskit.gladiabots.com/) · [개발사 CPU 한도 설명](https://store.steampowered.com/oldnews/?appgroupname=Gladiabots&appids=871930&enddate=1546329600&feed=steam_community_announcements) · [TIS-100 커뮤니티 가이드](https://steamcommunity.com/sharedfiles/filedetails/?id=563204874)
- **Castline 적용** — 글자 수는 어떤 상황에 대응할 규칙을 넣을지 결정하는 게임 자원으로 시험한다. 실행 시간과 호출 횟수는 런타임에서 따로 제한한다. 주로 줄바꿈이나 변수 이름을 줄이게 된다면 글자 수나 집계 방식을 조정한다.

## 유희왕과 하스스톤 · 상대의 실제 행동에 반응하는 함정

- **확인한 규칙과 전략** — 유희왕 공식 룰북의 일반 함정은 먼저 세트하고 다음 턴부터 조건에 따라 발동할 수 있다. 하스스톤의 마법 차단은 상대가 주문을 사용하면 발동하는 비밀이다. 하스스톤 위키는 약한 카드나 행동으로 비밀을 시험하고 소모시키는 전략을 설명한다. [유희왕 공식 룰북](https://img.yugioh-card.com/en/downloads/rulebook/SD_RuleBook_EN_10.pdf) · [하스스톤 공식 마법 차단 카드](https://hearthstone.blizzard.com/en-us/cards/69607) · [하스스톤 비밀 위키](https://hearthstone.wiki.gg/wiki/Secret)
- **Castline 적용** — 공개 상태에 쓰는 `if`는 내가 낼 수를 고른다. 함정은 메인이나 후속 행동 하나와 마나를 들여 설치하고, 활성화 이후 조건을 충족하면 자동으로 발동한다. 상대에게는 설치 여부가 보여서 약한 주문으로 반응을 시험하거나 만료를 기다릴 수 있다.

## Mage Wars Arena · 설치 비용과 공개 비용

- **확인한 규칙** — 인챈트 카드는 설치 비용을 내고 뒤집어 둔다. 공개할 때 별도의 공개 비용을 낼 수 있으며, 비용을 내지 않으면 효과 없이 폐기한다. [Arcane Wonders 공식 룰북](https://www.arcanewonders.com/wp-content/uploads/sites/6/2024/06/Mage_Wars_Arena_Rulebook.pdf)
- **Castline 후보** — 발동 조건이 드물고 보상이 큰 함정에만 발동 비용을 시험한다. 예를 들어 **약해진 지면**은 설치 시 남은 마나를 쓰고, 실제로 거대 지상 소환물이 등장할 때 소액을 더 낼 수 있는지 검사하는 변형이다.

## 유희왕 · 상대 함정의 발동에 대응하기

- **확인한 규칙** — 도적의 7가지 도구는 상대 함정이 발동할 때 생명점 1,000을 내고 그 발동을 무효화해 파괴하는 카운터 함정이다. [Konami 공식 카드 데이터베이스](https://www.db.yugioh-card.com/yugiohdb/card_search.action?cid=4863&ope=2&request_locale=en)
- **Castline 후보** — **함정 봉쇄**를 미리 설치하면, 다음에 상대 함정이 발동할 때 그 함정 하나를 공개하고 무효화한다. 기존 자동 발동 흐름에서 한 번만 반응하는 안이다.

## Duelists of Eden · 주문의 실제 범위를 연습하기

- **확인한 규칙** — 개발자 설명은 카드 덱을 사용하는 격자 대결을 소개한다. 연습 모드는 실제 피격 범위와 캐릭터 상태를 볼 수 있고, 덱도 바로 수정할 수 있다. [개발자 Steam 설명](https://store.steampowered.com/app/1664200/Duelists_of_Eden/)
- **Castline 후보** — 연습에서 폭풍이 맞히는 구역과 화산 폭발이 남기는 한 칸을 표시한다. **대피**는 후속에 내 소환수 하나를 같은 구역의 빈칸으로 옮겨, 폭발 이후의 지속 피해를 피하는 데 쓴다.

### 다음 주문 후보

| 후보      | 효과                                                                                                                               |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| 물 붓기   | 지정한 한 칸에 물을 깔아 용암을 식히거나 기존 불 위에서 수증기를 만든다.                                                           |
| 대피      | 후속에 내 소환수 한 기를 다른 빈칸으로 옮긴다.                                                                                     |
| 함정 봉쇄 | 상대가 다음에 발동하는 함정 하나의 효과를 막는다.                                                                                  |
| 칠연 볼트 | 칠성 연사의 조건을 만들 수 있게 한 묶음으로 볼트 7발을 발사한다. 한 대상에 집중할 수 있는 발수와 화염 대지 보너스는 함께 시험한다. |
