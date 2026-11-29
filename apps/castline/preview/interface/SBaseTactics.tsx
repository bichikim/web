import {BASE_SCRIPT_LIMIT} from '../duel/catalog'
import {scriptLength} from '../tactics/source'
import {field, smallLabel} from './styles'

interface SBaseTacticsProps {
  readonly source: string
  readonly onEdit: (source: string) => void
}

export function SBaseTactics(props: SBaseTacticsProps) {
  const count = () => scriptLength(props.source)

  return (
    <details class="mb-4 rounded-md border border-solid border-[#3b4b51] px-3 py-2">
      <summary class="cursor-pointer text-sm font-semibold text-[#e4ebe7]">기본 전술 코드</summary>
      <p id="base-tactic-help" class="mb-2 mt-2 text-xs leading-relaxed text-[#bbc7c9]">
        단계별 코드를 비우면 <code>main()</code>, <code>react()</code>, <code>followUp()</code> 중
        현재 단계의 함수를 실행합니다.
      </p>
      <label class={smallLabel} for="base-tactic">
        한 판 동안 사용할 TypeScript
      </label>
      <textarea
        id="base-tactic"
        rows={8}
        spellcheck={false}
        aria-describedby="base-tactic-help base-tactic-count"
        class={`${field} mt-1 box-border block w-full resize-y font-mono leading-relaxed`}
        value={props.source}
        onInput={(event) => props.onEdit(event.currentTarget.value)}
      />
      <div class="mt-2">
        <span
          id="base-tactic-count"
          class={[
            'text-xs tabular-nums',
            count() > BASE_SCRIPT_LIMIT ? 'text-[#ffc495]' : 'text-[#aebcbe]',
          ]}
        >
          {count()} / {BASE_SCRIPT_LIMIT}자
        </span>
      </div>
    </details>
  )
}
