export const SSpeechLoadingRing = () => (
  <svg
    aria-hidden="true"
    data-speech-loading-ring
    viewBox="0 0 24 24"
    class="pointer-events-none absolute inset-0 size-full fill-none stroke-current
      [stroke-width:1.5] motion-safe:animate-spin"
  >
    <circle cx="12" cy="12" r="10" class="opacity-20" />
    <circle cx="12" cy="12" r="10" class="[stroke-dasharray:17_46] [stroke-linecap:round]" />
  </svg>
)
