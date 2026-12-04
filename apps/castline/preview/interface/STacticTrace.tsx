import {For, Show} from 'solid-js'
import {type TacticTrace} from '../tactics/source'

interface STacticTraceProps {
  readonly trace: TacticTrace
}

const descriptions: Readonly<Record<TacticTrace['mode'], string>> = {
  base: '기본 전술 실행',
  empty: '빈 코드로 확정',
  'missing-handler': '기본 전술에 현재 단계 함수 없음',
  phase: '단계별 전술 실행',
  skip: '넘기기 선택',
}

export function STacticTrace(props: STacticTraceProps) {
  return (
    <div class="mt-2 text-xs leading-relaxed text-[#b9d4cc]" aria-label="내 전술 판정">
      <p class="m-0">
        내 전술 · {descriptions[props.trace.mode]} ·{' '}
        {props.trace.orderCount ? `선택한 주문 ${props.trace.orderCount}개` : '선택한 주문 없음'}
      </p>
      <Show when={props.trace.conditions.length}>
        <details open={props.trace.orderCount === 0}>
          <summary class="cursor-pointer">조건 판정</summary>
          <ul class="m-0 pl-4">
            <For each={props.trace.conditions}>
              {(condition) => (
                <li>
                  {condition.editor === 'base' ? '기본' : '단계별'} {condition.line}행 ·{' '}
                  <code class="break-all">{condition.expression}</code> ·{' '}
                  {condition.matched ? '참' : '거짓'}
                </li>
              )}
            </For>
          </ul>
          <Show when={props.trace.omitted}>
            <p class="m-0">조건 판정 {props.trace.omitted}개 생략</p>
          </Show>
        </details>
      </Show>
    </div>
  )
}
