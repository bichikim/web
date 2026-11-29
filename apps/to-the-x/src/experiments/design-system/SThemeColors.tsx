import {For} from 'solid-js'
import {THEME_TOKENS} from '../../theme/colors'
import {THEME_PRESETS} from '../../theme/presets'
import {setThemeColor, setThemePalette, themeColor} from '../../theme/theme'

const SWATCH_CLASSES = [
  'h-14 w-full cursor-pointer appearance-none overflow-hidden rounded-sm border border-line ',
  'bg-transparent p-0 focus-visible:outline-signal [&::-webkit-color-swatch-wrapper]:p-0 ',
  '[&::-webkit-color-swatch]:border-0 [&::-moz-color-swatch]:border-0',
].join('')
const PREVIEW_TOKENS = ['ink', 'panel', 'line', 'paper', 'signal', 'amber'] as const
const PRESET_CLASSES = [
  'grid min-w-0 cursor-pointer gap-2 rounded-sm border border-line bg-panel p-2 text-left',
  'text-sm text-paper hover:border-signal focus-visible:outline-signal aria-pressed:border-signal',
].join(' ')

export const SThemeColors = () => (
  <section aria-labelledby="design-colors" class="grid min-w-0 gap-4">
    <h2 id="design-colors" class="m-0 border-b border-line pb-3 text-base font-medium">
      색상
    </h2>
    <div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
      <For each={THEME_PRESETS}>
        {(preset) => {
          const selected = () =>
            THEME_TOKENS.every((token) => themeColor(token) === preset.colors[token])
          return (
            <button
              aria-pressed={selected() ? 'true' : 'false'}
              class={PRESET_CLASSES}
              type="button"
              onClick={() => setThemePalette(preset.colors)}
            >
              <span
                aria-hidden="true"
                class="flex h-5 overflow-hidden rounded-sm border border-line"
              >
                <For each={PREVIEW_TOKENS}>
                  {(token) => (
                    <span
                      class="flex-1 bg-[var(--swatch)]"
                      style={{'--swatch': preset.colors[token]}}
                    />
                  )}
                </For>
              </span>
              <span class="flex items-center justify-between gap-1">
                {preset.name}
                <span aria-hidden="true" class={['text-signal', {invisible: !selected()}]}>
                  ✓
                </span>
              </span>
            </button>
          )
        }}
      </For>
    </div>
    <ul class="m-0 grid list-none grid-cols-2 gap-3 p-0 sm:grid-cols-5">
      <For each={THEME_TOKENS}>
        {(token) => (
          <li class="min-w-0">
            <label class="grid min-w-0 cursor-pointer gap-1 font-mono text-xs">
              <span class="break-words text-paper">{token}</span>
              <input
                type="color"
                aria-label={token}
                class={SWATCH_CLASSES}
                value={themeColor(token)}
                onInput={(event) => setThemeColor(token, event.currentTarget.value)}
              />
              <code class="text-muted">{themeColor(token)}</code>
            </label>
          </li>
        )}
      </For>
    </ul>
  </section>
)
