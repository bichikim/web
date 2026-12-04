import {For} from 'solid-js'
import {PHASE_NAMES, SPELL_NAMES, SPELLS} from '../duel/catalog'
import {spellPhases} from '../duel/prepare'
import {spellSummary} from '../duel/spell-summary'
import {agentGuideLink} from '../network/client'
import {quickReference} from './strategy'
import {button} from './styles'

export function SSpellBook() {
  return (
    <details class="mt-2 w-fit max-w-full">
      <summary class={button}>주문 API</summary>
      <div class="mt-2 max-h-60 space-y-3 overflow-y-auto rounded border border-solid border-[#30383e] p-3">
        <a class="text-sm text-[#a4e7ce]" href={agentGuideLink()} target="_blank" rel="noreferrer">
          전체 마법·전술 설명서 (.md)
        </a>
        <pre class="m-0 mt-3 whitespace-pre-wrap break-words text-xs leading-relaxed text-[#cbded9]">
          {quickReference}
        </pre>
        <ul class="list-none gap-1 p-0 text-xs text-[#cfdddc] sm:columns-2">
          <For each={SPELLS}>
            {(spell) => (
              <li class="mb-1 break-inside-avoid">
                {SPELL_NAMES[spell.id]} <code class="text-[#a9cbbf]">{spell.id}</code> ·{' '}
                {spellPhases(spell)
                  .map((phase) => PHASE_NAMES[phase])
                  .join('/')}
                <span class="block text-[#afc0c5]">{spellSummary(spell)}</span>
              </li>
            )}
          </For>
        </ul>
      </div>
    </details>
  )
}
