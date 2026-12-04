import {createSignal, For, onSettled} from 'solid-js'

interface MinimapView {
  readonly left: number
  readonly top: number
  readonly x: number
  readonly z: number
  readonly tiles: Uint8Array
}

declare global {
  interface DocumentEventMap {
    'tilekit-minimap': CustomEvent<MinimapView | null>
  }
}

const size = 17
const cellCenter = 0.5
const percentage = 100
const cells = Array.from({length: size * size}, (_, index) => index)
const palette = [
  'bg-[#748d58]',
  'bg-[#377d91]',
  'bg-[#e1c78e]',
  'bg-[#cf9561]',
  'bg-[#a45440]',
  'bg-[#4a6648]',
]

function markerPosition(cell = 0, origin = 0) {
  return `${((cell - origin + cellCenter) * percentage) / size}%`
}

export function Minimap() {
  const [view, setView] = createSignal<MinimapView | null>(null)
  const [tiles, setTiles] = createSignal<Uint8Array>(new Uint8Array(0))

  onSettled(() => {
    const listeners = new AbortController()
    document.addEventListener(
      'tilekit-minimap',
      (event) => {
        const next = event.detail
        const previous = view()
        if (
          next !== null &&
          (previous?.left !== next.left ||
            previous.top !== next.top ||
            next.tiles.some((tile, index) => tile !== previous.tiles[index]))
        ) {
          setTiles(next.tiles)
        }
        setView(next)
      },
      {signal: listeners.signal},
    )
    return () => listeners.abort()
  })

  return (
    <div
      aria-label={`미니맵 · 위치 (${view()?.x}, ${view()?.z})`}
      class="pointer-events-none absolute right-[max(1rem,env(safe-area-inset-right))]
        top-[calc(max(1rem,env(safe-area-inset-top))+3.5rem)] w-24 box-border rounded-xl
        border border-solid border-[#53675c] bg-[#172820]/96 p-1.5 shadow-lg md:w-36"
      hidden={view() === null}
      role="img"
    >
      <div class="relative grid aspect-square grid-cols-[repeat(17,minmax(0,1fr))] overflow-hidden rounded-md">
        <For each={cells}>{(index) => <span class={palette[tiles()[index] ?? 0]} />}</For>
        <span
          class="absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full
            border-2 border-solid border-[#172820] bg-[#ffedab] left-[var(--map-x)] top-[var(--map-z)]"
          style={{
            '--map-x': markerPosition(view()?.x, view()?.left),
            '--map-z': markerPosition(view()?.z, view()?.top),
          }}
        />
      </div>
      <span class="absolute left-2 top-2 rounded-sm bg-[#172820]/90 px-1 text-xs font-semibold text-[#fff7e6]">
        N
      </span>
    </div>
  )
}
