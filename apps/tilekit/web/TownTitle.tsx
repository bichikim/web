import {Show} from 'solid-js'

type Launch = 'new' | 'continue'

interface TownTitleProps {
  readonly hasSave: boolean
  readonly message: string | null
  readonly onStart: (launch: Launch) => void
  readonly ready: boolean
}

const cover = new URL('./images/birdnaru.webp', import.meta.url).href
const button = `min-h-13 cursor-pointer rounded-xl border border-solid px-5 text-base font-semibold
  transition-colors focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-[#ffdd9a]
  disabled:cursor-default`

export function TownTitle(props: TownTitleProps) {
  return (
    <main
      aria-labelledby="town-title"
      class="relative isolate grid min-h-100dvh items-end overflow-hidden bg-[#101e19] text-[#fff7e6] md:items-center"
    >
      <img
        src={cover}
        alt=""
        class="pointer-events-none absolute inset-0 h-full w-full [object-fit:cover] [object-position:54%_center]"
      />
      <div
        aria-hidden="true"
        class="pointer-events-none absolute inset-0
          bg-[linear-gradient(0deg,#101e19_0%,#101e19ed_27%,#101e1955_54%,transparent_79%)]
          md:bg-[linear-gradient(90deg,#101e19_0%,#101e19d9_27%,#101e1940_51%,transparent_72%)]"
      />
      <section
        class="relative mx-auto mb-[max(2.5rem,env(safe-area-inset-bottom))]
          w-[min(21rem,calc(100%-3rem))] md:mx-0 md:mb-0 md:ml-[clamp(3rem,9vw,10rem)]"
      >
        <h1
          id="town-title"
          class="m-0 mb-7 text-6xl leading-none font-extrabold tracking-tight md:mb-9 md:text-7xl"
        >
          버드나루
        </h1>
        <div class="grid gap-2.5">
          <button
            type="button"
            class={`${button} border-[#ffdd9a] bg-[#ffdd9a] text-[#172820] hover:bg-[#ffecbd]
              disabled:border-[#b5c4a5]/32 disabled:bg-[#14271e]/68 disabled:text-[#bdc7b2]`}
            disabled={!props.ready || !props.hasSave}
            onClick={() => props.onStart('continue')}
          >
            이어하기
          </button>
          <button
            type="button"
            class={`${button} border-[#b5c4a5]/60 bg-[#172820]/78 text-[#fff7e6] hover:bg-[#344a3b]
              data-[primary=true]:border-[#ffdd9a] data-[primary=true]:bg-[#ffdd9a]
              data-[primary=true]:text-[#172820] data-[primary=true]:hover:bg-[#ffecbd] disabled:opacity-55`}
            data-primary={props.hasSave ? undefined : 'true'}
            disabled={!props.ready}
            onClick={() => props.onStart('new')}
          >
            새 게임
          </button>
        </div>
        <Show when={props.message}>
          {(message) => (
            <p role="alert" class="my-3 text-sm text-[#ffe0b9]">
              {message()}
            </p>
          )}
        </Show>
        <a
          href="?example=lifecycle"
          class="mt-4 inline-flex min-h-11 items-center rounded-sm text-sm text-[#d6dece] underline-offset-4
            hover:text-[#fff7e6] focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-[#ffdd9a]"
        >
          예제
        </a>
      </section>
    </main>
  )
}
