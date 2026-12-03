import {EFFECT_TOPICS} from './effect-topics'
import {SEncyclopediaSplit} from './SEncyclopediaSplit'
import {createMemo, For, Show} from 'solid-js'
import {SEncyclopediaMarkdown} from './SEncyclopediaMarkdown'
import {COLONY_TOPICS} from './colony-basics'
import {EVENT_TOPICS} from './event-topics'
const SECTIONS = {
  colony: {detailLabel: '기본 개념 상세', listLabel: '기본 개념 목록', topics: COLONY_TOPICS},
  effects: {detailLabel: '버프·디버프', listLabel: '버프·디버프', topics: EFFECT_TOPICS},
  events: {detailLabel: '이벤트', listLabel: '이벤트', topics: EVENT_TOPICS},
} as const
export interface SEncyclopediaTopicsProps {
  readonly section?: keyof typeof SECTIONS
  readonly topic?: string
}
export const SEncyclopediaTopics = (props: SEncyclopediaTopicsProps) => {
  const section = createMemo(() => SECTIONS[props.section ?? 'colony'])
  const topics = createMemo(() => section().topics)
  const topic = createMemo(() => topics().find((entry) => entry.id === props.topic) ?? topics()[0])
  const source = () => `${props.section ?? 'colony'}/${topic().id}.md`
  return (
    <SEncyclopediaSplit
      list={
        <nav
          class="flex h-full min-h-0 flex-col gap-2 overflow-y-auto overscroll-contain
            border-b border-line p-2 md:border-b-0"
          aria-label={section().listLabel}
        >
          <ul class="m-0 grid grid-cols-1 list-none gap-0 p-0">
            <For each={topics()}>
              {(entry) => (
                <li>
                  <a
                    class={[
                      [
                        'flex min-h-6 items-center border border-transparent px-3 py-0',
                        'text-sm text-paper no-underline hover:bg-panel focus-visible:outline-signal',
                      ].join(' '),
                      {
                        'bg-panel': topic().id === entry.id,
                        'border-signal': topic().id === entry.id,
                      },
                    ]}
                    href={`#/encyclopedia/${props.section ?? 'colony'}/${entry.id}`}
                    aria-current={topic().id === entry.id ? 'page' : undefined}
                  >
                    <span>{entry.title}</span>
                  </a>
                </li>
              )}
            </For>
          </ul>
        </nav>
      }
    >
      <section
        class="h-full min-h-0 min-w-0 space-y-2 overflow-y-auto overscroll-contain p-3 lg:p-5"
        aria-label={section().detailLabel}
      >
        <header>
          <h2 class="m-0 text-base font-medium lg:text-xl">{topic().title}</h2>
          <div class="text-xs text-muted">
            <Show when={topic().summary}>
              {(summary) => <SEncyclopediaMarkdown nodes={[summary()]} source={source()} />}
            </Show>
          </div>
        </header>
        <Show when={topic().intro.length > 0}>
          <div class="text-sm leading-relaxed">
            <SEncyclopediaMarkdown nodes={topic().intro} source={source()} />
          </div>
        </Show>
        <div class="flex min-h-0 flex-col gap-1 text-xs leading-5 lg:text-sm">
          <For each={topic().sections}>
            {(section) => (
              <section class="min-w-0 border-b border-line/60 pb-1">
                <h3 class="m-0 font-normal text-muted">
                  <SEncyclopediaMarkdown nodes={section.heading.children} source={source()} />
                </h3>
                <div>
                  <SEncyclopediaMarkdown nodes={section.blocks} source={source()} />
                </div>
              </section>
            )}
          </For>
        </div>
      </section>
    </SEncyclopediaSplit>
  )
}
