import {
  AntiAliasing,
  anti_aliasing as antiAliasing,
  set_anti_aliasing as setAntiAliasing,
  set_preview_shadows as setPreviewShadows,
  supported_msaa_samples as supportedMsaaSamples,
} from '/engine/tilekit.js'

const MSAA_X2 = 2
const MSAA_X4 = 4
const MSAA_X8 = 8

const choices = [
  [AntiAliasing.Off, '끄기'],
  [AntiAliasing.Fxaa, 'FXAA'],
  [AntiAliasing.Smaa, 'SMAA'],
  [AntiAliasing.Msaa2, 'MSAA 2×', MSAA_X2],
  [AntiAliasing.Msaa4, 'MSAA 4×', MSAA_X4],
  [AntiAliasing.Msaa8, 'MSAA 8×', MSAA_X8],
]

export function bindTownGraphics(frameState, reportFailure) {
  const select = document.getElementById('anti-aliasing')
  const shadows = document.getElementById('render-shadows')
  const onAntiAliasing = () => {
    reportFailure(() => setAntiAliasing(Number(select.value)))
    select.value = String(antiAliasing())
  }
  const onShadows = () => reportFailure(() => setPreviewShadows(shadows.checked))
  select.addEventListener('change', onAntiAliasing)
  shadows.addEventListener('change', onShadows)

  const populate = () => {
    if (frameState.textContent === '') {
      return
    }
    ready.disconnect()
    const samples = supportedMsaaSamples()
    select.replaceChildren(
      ...choices
        .filter(([, , count]) => count === undefined || samples.includes(count))
        .map(([value, label]) => new Option(label, String(value))),
    )
    select.value = String(antiAliasing())
    select.disabled = false
  }
  const ready = new MutationObserver(populate)
  ready.observe(frameState, {childList: true})
  populate()

  return () => {
    ready.disconnect()
    select.removeEventListener('change', onAntiAliasing)
    shadows.removeEventListener('change', onShadows)
  }
}
