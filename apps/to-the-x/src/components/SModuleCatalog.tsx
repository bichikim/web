import {For, Show} from 'solid-js'
import overview from '../content/encyclopedia/modules/overview.md?raw'
import {MODULES} from '../game/catalog'
import {INSTALLABLE_MODULES, type ModuleId} from '../game/types'
import {SEncyclopediaMarkdown} from './SEncyclopediaMarkdown'
import {SEncyclopediaSplit} from './SEncyclopediaSplit'
import {SReadings} from './SReadings'
import {encyclopediaHref} from './encyclopedia-location'
import {moduleReadings} from './module-readings'
import {parseEncyclopediaDocument} from './parse-encyclopedia-document'
const OVERVIEW = parseEncyclopediaDocument(overview)
const OVERVIEW_NODES =
  OVERVIEW.summary === null ? OVERVIEW.intro : [OVERVIEW.summary, ...OVERVIEW.intro]
const ENTRIES = [null, ...INSTALLABLE_MODULES]
export interface SModuleCatalogProps {
  readonly kind: ModuleId | null
}
export const SModuleCatalog = (props: SModuleCatalogProps) => (
  <SEncyclopediaSplit
    list={
      <nav
        class="flex h-full min-h-0 flex-col overflow-y-auto overscroll-contain border-b border-line p-2 md:border-b-0"
        aria-label="모함 모듈 목록"
      >
        <ul class="m-0 grid list-none gap-1 p-0">
          <For each={ENTRIES}>
            {(kind) => (
              <li>
                <a
                  href={encyclopediaHref({kind, section: 'modules'})}
                  class={[
                    [
                      'flex min-h-11 items-center border border-transparent px-3 py-1',
                      'text-sm text-paper no-underline hover:bg-panel focus-visible:outline-signal',
                    ].join(' '),
                    {
                      'bg-panel': props.kind === kind,
                      'border-signal': props.kind === kind,
                    },
                  ]}
                  aria-current={props.kind === kind ? 'page' : undefined}
                >
                  {kind === null ? OVERVIEW.title : MODULES[kind].name}
                </a>
              </li>
            )}
          </For>
        </ul>
      </nav>
    }
  >
    <Show
      when={props.kind}
      fallback={
        <section
          class="h-full min-h-0 min-w-0 space-y-3 overflow-y-auto overscroll-contain p-3
              lg:p-5 [&_img]:h-auto [&_img]:w-full [&_img]:max-w-3xl"
          aria-label={OVERVIEW.title}
        >
          <h2 class="m-0 text-base font-medium lg:text-xl">{OVERVIEW.title}</h2>
          <div class="max-w-3xl text-sm leading-relaxed">
            <SEncyclopediaMarkdown nodes={OVERVIEW_NODES} source="modules/overview.md" />
          </div>
        </section>
      }
    >
      {(kind) => (
        <section
          class="flex h-full min-h-0 min-w-0 flex-col gap-3 overflow-y-auto overscroll-contain p-3 lg:p-5"
          aria-label="모함 모듈 목록"
        >
          <h2 class="m-0 text-base font-medium lg:text-xl">{MODULES[kind()].name}</h2>
          <Show when={MODULES[kind()].description}>
            {(description) => <p class="m-0 text-sm leading-relaxed">{description()}</p>}
          </Show>
          <SReadings rows={moduleReadings(kind())} />
        </section>
      )}
    </Show>
  </SEncyclopediaSplit>
)
