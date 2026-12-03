import {For} from 'solid-js'
import {EVENT_ARTIFACTS, type EventTrigger} from '../game/events/artifact-catalog'

const COLUMNS: readonly {readonly id: EventTrigger; readonly name: string}[] = [
  {id: 'exploration', name: '탐사'},
  {id: 'operation', name: '시설 운영'},
]
export const SEventArtifactList = () => (
  <div class="min-w-0 overflow-x-auto">
    <table class="w-full border-collapse text-left text-sm leading-relaxed">
      <thead>
        <tr>
          <th scope="col" class="border-b border-line p-2 font-medium">
            아티팩트
          </th>
          <For each={COLUMNS}>
            {(column) => (
              <th scope="col" class="border-b border-line p-2 font-medium">
                {column.name}
              </th>
            )}
          </For>
        </tr>
      </thead>
      <tbody>
        <For each={EVENT_ARTIFACTS}>
          {(artifact) => (
            <tr>
              <th scope="row" class="border-b border-line p-2 align-top font-medium">
                {artifact.name}
              </th>
              <For each={COLUMNS}>
                {(column) => (
                  <td class="border-b border-line p-2 align-top">
                    <For each={artifact.uses[column.id]?.effects} fallback="—">
                      {(effect) => <p class="m-0">{effect}</p>}
                    </For>
                  </td>
                )}
              </For>
            </tr>
          )}
        </For>
      </tbody>
    </table>
  </div>
)
