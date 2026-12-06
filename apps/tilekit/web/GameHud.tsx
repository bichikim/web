import {createSignal, For, onSettled, Show} from 'solid-js'

const anchors = ['top_left', 'top_right', 'bottom_left', 'bottom_right'] as const

interface HudMeter {
  readonly max: number
  readonly value: number
}

interface HudItem {
  readonly icon: string | null
  readonly label: string
  readonly meter: HudMeter | null
  readonly text: string | null
}

interface HudPanel {
  readonly anchor: (typeof anchors)[number]
  readonly id: number
  readonly items: readonly HudItem[]
}

declare global {
  interface DocumentEventMap {
    'tilekit-hud': CustomEvent<readonly HudPanel[]>
  }
}

export function GameHud() {
  const [panels, setPanels] = createSignal<readonly HudPanel[]>([])

  onSettled(() => {
    const listeners = new AbortController()
    document.addEventListener('tilekit-hud', (event) => setPanels(event.detail), {
      signal: listeners.signal,
    })
    return () => listeners.abort()
  })

  return (
    <div class="absolute inset-0 pointer-events-none" aria-live="polite">
      <For each={anchors}>
        {(anchor) => (
          <div
            data-anchor={anchor.replace('_', '-')}
            class="absolute grid max-w-[calc(100%-2rem)] gap-2 text-sm text-[#fff7e6]
              data-[anchor=top-left]:left-[max(1rem,env(safe-area-inset-left))]
              data-[anchor=top-right]:right-[max(1rem,env(safe-area-inset-right))]
              data-[anchor=bottom-left]:left-[max(1rem,env(safe-area-inset-left))]
              data-[anchor=bottom-right]:right-[max(1rem,env(safe-area-inset-right))]
              data-[anchor=top-left]:justify-items-start data-[anchor=bottom-left]:justify-items-start
              data-[anchor=top-right]:justify-items-end data-[anchor=bottom-right]:justify-items-end
              data-[anchor=top-left]:top-4 data-[anchor=top-right]:top-4
              data-[anchor=bottom-left]:bottom-4 data-[anchor=bottom-right]:bottom-4
              group-data-[view=game]:data-[anchor=top-left]:top-[calc(max(1rem,env(safe-area-inset-top))+3.5rem)]
              group-data-[view=game]:data-[anchor=top-right]:top-[calc(max(1rem,env(safe-area-inset-top))+3.5rem)]
              group-data-[view=game]:data-[anchor=bottom-left]:bottom-[calc(8rem+env(safe-area-inset-bottom))]
              group-data-[view=game]:data-[anchor=bottom-right]:bottom-[calc(8rem+env(safe-area-inset-bottom))]"
          >
            <For
              each={panels().filter((panel) => panel.anchor === anchor)}
              keyed={(panel) => panel.id}
            >
              {(panel) => (
                <dl class="m-0 flex max-w-full flex-wrap gap-x-4 gap-y-2 rounded-xl bg-[#172820]/96 px-3 py-2">
                  <For each={panel().items} keyed={false}>
                    {(item) => (
                      <div class="min-w-0">
                        <dt class="flex items-center gap-1 break-anywhere text-xs leading-tight text-[#d6dece]">
                          <Show when={item().icon}>
                            {(icon) => <span aria-hidden="true">{icon()}</span>}
                          </Show>
                          {item().label}
                        </dt>
                        <dd class="m-0 break-anywhere font-semibold tabular-nums">
                          <Show when={item().meter}>
                            {(meter) => (
                              <meter
                                class="block h-3 w-20"
                                aria-label={item().label}
                                min={0}
                                max={meter().max}
                                value={meter().value}
                              />
                            )}
                          </Show>
                          {item().text}
                        </dd>
                      </div>
                    )}
                  </For>
                </dl>
              )}
            </For>
          </div>
        )}
      </For>
    </div>
  )
}
