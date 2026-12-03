import {createRandom} from '../../game/generation/random'
import type {StoryStructure, StructureKind} from './types'

const PATTERNS: Readonly<Record<StructureKind, readonly StoryStructure[]>> = {
  breakdown: [
    {
      choices: [
        {
          action: '가동을 유지하며 수리한다.',
          failure: {
            effects: [{delta: -2, target: 'consumables'}],
            result: '가동을 유지한 채 수리를 시도했지만 기능을 복구하지 못한다.',
          },
          id: 'A',
          success: {result: '가동을 유지한 채 시설의 기능을 복구한다.'},
        },
        {
          action: '가동을 중단하고 수리한다.',
          failure: {result: '가동을 중단하고 수리했지만 기능을 복구하지 못한다.'},
          id: 'B',
          success: {
            effects: [{delta: 2, target: 'crewExperience'}],
            result: '시설을 수리해 다시 가동할 수 있게 한다.',
          },
        },
      ],
      commonFailure: [{delta: -1, target: 'population'}],
      constraint: '가동을 중단하면 생활에 지장이 생긴다.',
      situation: '생존에 필요한 시설이 고장 난다.',
    },
  ],
  rescue: [
    {
      choices: [
        {
          action: '첫 번째 구조 요청을 돕는다.',
          failure: {result: '첫 번째 요청의 대상을 구조하지 못한다.'},
          id: 'A',
          success: {
            effects: [{delta: 3, target: 'crewExperience'}],
            result: '첫 번째 요청의 대상을 안전하게 구조한다.',
          },
        },
        {
          action: '두 번째 구조 요청을 돕는다.',
          failure: {result: '두 번째 요청의 대상을 구조하지 못한다.'},
          id: 'B',
          success: {
            effects: [{delta: 5, target: 'research'}],
            result: '두 번째 요청의 대상을 안전하게 구조한다.',
          },
        },
      ],
      commonSuccess: [{delta: 1, target: 'population'}],
      constraint: '한 곳만 구조할 수 있다.',
      situation: '두 곳에서 구조 요청을 받는다.',
    },
    {
      choices: [
        {
          action: '대상들을 차례로 안전한 곳으로 옮긴다.',
          failure: {result: '이동을 마치지 못해 두 곳의 대상을 모두 구조하는 데 실패한다.'},
          id: 'A',
          success: {
            effects: [{delta: 3, target: 'crewExperience'}],
            result: '두 곳의 대상을 모두 안전하게 구조한다.',
          },
        },
        {
          action: '대상들이 한 곳으로 모일 수 있게 돕고 함께 구조한다.',
          failure: {result: '대상들을 한 곳에 모으지 못해 모두 구조하는 데 실패한다.'},
          id: 'B',
          success: {
            effects: [{delta: 5, target: 'research'}],
            result: '한 곳에 모인 대상을 모두 안전하게 구조한다.',
          },
        },
      ],
      commonSuccess: [{delta: 1, target: 'population'}],
      constraint: '모두 구해야 하지만 한 번에 함께 이동시킬 수 없다.',
      situation: '서로 떨어진 두 곳에서 구조 요청을 받는다.',
    },
  ],
  signal: [
    {
      choices: [
        {
          action: '거리를 유지하고 신호를 분석한다.',
          failure: {result: '정보가 부족해 신호의 정체를 확인하지 못한다.'},
          id: 'A',
          success: {result: '거리를 유지한 채 신호의 정체를 확인한다.'},
        },
        {
          action: '신호가 오는 곳으로 접근해 조사한다.',
          failure: {
            effects: [{delta: -2, target: 'energy'}],
            result: '접근 중 문제가 생겨 조사를 마치지 못하고 추가 에너지를 소모한다.',
          },
          id: 'B',
          success: {result: '직접 조사해 신호의 정체를 확인한다.'},
        },
      ],
      commonSuccess: [{delta: 5, target: 'research'}],
      constraint: '멀리서는 정보가 부족하고 직접 접근하면 위험이 있다.',
      situation: '출처를 알 수 없는 신호를 수신한다.',
    },
  ],
}

export const randomStructure = (seed: number, kind: StructureKind): StoryStructure => {
  const TURN_VARIANTS = 3
  const random = createRandom(seed, `story-structure:${kind}`)
  const patterns = PATTERNS[kind]
  const selected = patterns[Math.floor(random() * patterns.length)]
  const turns = 1 + Math.floor(random() * TURN_VARIANTS)
  return {
    ...selected,
    choices: selected.choices.map((choice) => ({
      ...choice,
      cost: {energy: 2, timing: 'per-turn', turns},
    })),
  }
}
