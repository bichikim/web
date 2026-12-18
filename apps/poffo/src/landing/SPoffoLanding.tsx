import ash from '../../../wallpaper-web/public/wallpapers/ash-afternoon/window.webp?url'

const navigationLink = 'text-inherit underline-offset-5 hover:underline focus-visible:outline-2'
const editorLink =
  'inline-flex min-h-12 items-center gap-4 rounded-full bg-[#38235c] px-6 py-3 ' +
  'text-sm text-white font-750 no-underline hover:bg-[#503182] ' +
  'focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#38235c]'

export const SPoffoLanding = () => (
  <div class="min-h-screen bg-[#f9f6ef] text-[#242036] font-sans">
    <header class="mx-auto max-w-7xl flex items-center justify-between gap-6 px-6 py-6 sm:px-10">
      <a
        href="/"
        class={
          'text-3xl font-900 tracking-[-0.07em] text-inherit no-underline ' +
          'focus-visible:outline-2 focus-visible:outline-offset-4'
        }
      >
        Poffo<span class="text-[#684abb]">.</span>
      </a>
      <nav aria-label="주 메뉴" class="flex items-center gap-5 text-sm font-700 sm:gap-8">
        <a href="/editor" class={navigationLink}>
          에디터
        </a>
        <a href="#companion" class={navigationLink}>
          Companion
        </a>
      </nav>
    </header>
    <main class="mx-auto max-w-7xl px-6 pb-16 sm:px-10 sm:pb-24">
      <section
        aria-labelledby="intro-title"
        class="grid items-center gap-9 py-5 md:grid-cols-[0.95fr_1.05fr] md:gap-10 md:py-12"
      >
        <div class="flex flex-col items-start gap-6 sm:gap-8">
          <h1
            id="intro-title"
            class={
              'm-0 max-w-[11ch] text-[clamp(2.2rem,5vw,4.65rem)] font-850 ' +
              'leading-[1.14] tracking-[-0.075em] break-keep'
            }
          >
            캐릭터를 만들고, <span class="text-[#574193]">일상에서 만나요.</span>
          </h1>
          <p class="m-0 max-w-[32ch] text-base leading-7 text-[#51485e] break-keep sm:text-lg">
            일러스트에 표정과 움직임을 더하고, Android에서 내가 만든 캐릭터와 대화해 보세요.
          </p>
          <a href="/editor" class={editorLink}>
            웹 편집기 열기 <span aria-hidden="true">↗</span>
          </a>
        </div>
        <img
          src={ash}
          alt="꽃이 핀 창가에 앉은 Poffo 캐릭터 애쉬"
          width="1672"
          height="940"
          fetchpriority="high"
          class={
            'aspect-[6/5] block h-auto w-full rounded-[2rem] object-cover object-[36%_center] ' +
            'sm:aspect-[5/4] md:aspect-[1/1]'
          }
        />
      </section>
      <div class="mt-8 grid border-t border-[#d9d0d6] md:mt-10 md:grid-cols-2">
        <section aria-labelledby="editor-title" class="py-8 md:pr-12">
          <h2 id="editor-title" class="m-0 text-xl font-800">
            Poffo 에디터
          </h2>
          <p class="mb-0 mt-3 max-w-[35ch] leading-7 text-[#51485e] break-keep">
            레이어에 메시를 만들고 표정과 움직임을 연결해{' '}
            <span class="font-mono text-sm">.poffo</span> 캐릭터를 완성하세요.
          </p>
        </section>
        <section
          id="companion"
          aria-labelledby="companion-title"
          class="border-t border-[#d9d0d6] py-8 md:border-l md:border-t-0 md:pl-12"
        >
          <h2 id="companion-title" class="m-0 text-xl font-800">
            Poffo Companion
          </h2>
          <p class="mb-0 mt-3 max-w-[35ch] leading-7 text-[#51485e] break-keep">
            Android에서 캐릭터를 불러와 말을 걸어 보세요. 클라우드 대화와 기기에서 실행하는 대화
            모드를 지원해요.
          </p>
        </section>
      </div>
    </main>
  </div>
)
