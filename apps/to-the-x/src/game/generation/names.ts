import {createRandom} from './random'
const SYLLABLES = [
  '아',
  '에',
  '이',
  '오',
  '우',
  '라',
  '레',
  '리',
  '로',
  '루',
  '르',
  '나',
  '네',
  '니',
  '노',
  '누',
  '다',
  '데',
  '디',
  '도',
  '두',
  '드',
  '마',
  '메',
  '미',
  '모',
  '무',
  '바',
  '베',
  '비',
  '보',
  '부',
  '사',
  '세',
  '시',
  '소',
  '수',
  '스',
  '자',
  '제',
  '지',
  '조',
  '주',
  '차',
  '체',
  '치',
  '카',
  '케',
  '키',
  '코',
  '쿠',
  '타',
  '테',
  '티',
  '토',
  '투',
  '파',
  '페',
  '피',
  '포',
  '푸',
  '하',
  '헤',
  '히',
]
const RADIX = SYLLABLES.length
const NAME_LENGTH = 3
const CAPACITY = RADIX ** NAME_LENGTH
const STEP = 65537
/** Reproducible Korean syllable names; indices below the vocabulary capacity never collide. */
export const createNameGenerator = (seed: number, scope: string) => {
  const random = createRandom(seed, `names:${scope}`)
  const offset = Math.floor(random() * CAPACITY)
  return (index: number) => {
    const value = (index * STEP + offset) % CAPACITY
    return (
      SYLLABLES[value % RADIX] +
      SYLLABLES[Math.floor(value / RADIX) % RADIX] +
      SYLLABLES[Math.floor(value / RADIX ** 2)]
    )
  }
}
