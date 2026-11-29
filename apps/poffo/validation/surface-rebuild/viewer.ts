import 'virtual:uno.css'
import {createController} from './comparison/create-controller'
import {createDisplay} from './comparison/dom'
import type {ComparisonPage} from './comparison/page-types'
import {buffering, loadModel, type Probe} from './comparison/sdk'
import {runtimeOptions} from './comparison/runtime-options'
import type {ComparisonController, Control} from './comparison/types'

const read = async (name: string): Promise<unknown> => {
  const response = await fetch(name)
  if (!response.ok) {
    throw Error(`Cannot read ${name}: HTTP ${response.status}`)
  }
  return response.json()
}
// Local audit JSON is repository-owned; the SDK parser validates the full model.
const [config, probes, baseline] = (await Promise.all([
  read('../surface-audit/config.json'),
  read('../surface-audit/probes.json'),
  read('./input/approved.json'),
])) as [
  {controls: Array<Omit<Control, 'parameter'>>},
  Record<'source' | 'target', Probe[]>,
  {parameters: Control['parameter'][]},
]
const controls: Control[] = config.controls.map((control) => {
  const parameter = baseline.parameters.find((parameter) => parameter.id === control.target)
  if (parameter === undefined) {
    throw Error(`Missing parameter: ${control.target}`)
  }
  return {...control, parameter}
})
const runtime = runtimeOptions(location.search)
const lifecycle: {controller?: ComparisonController} = {}
const rendered = () => lifecycle.controller?.requestComposition()
const source = await loadModel({
  controls,
  label: '화이트캣 · 원본',
  onRender: rendered,
  probes: probes.source,
  role: 'source',
  runtime,
  url: '../../skills/poffo-authoring/assets/waist-hips/reference.poffo',
})
const previous = await loadModel({
  controls,
  label: 'dev · 이전',
  onRender: rendered,
  probes: probes.target,
  role: 'target',
  runtime,
  url: './input/approved.json',
})
const candidate = await loadModel({
  controls,
  label: 'dev · 새 LLM',
  onRender: rendered,
  probes: probes.target,
  role: 'target',
  runtime,
  url: './output/model.poffo',
})
const models = [source, previous, candidate]
const entries = models.map((model) => model.entry)
const display = createDisplay(entries, controls)
const controller = createController({
  controls,
  display,
  models: models.map((model) => model.model),
  schedule: requestAnimationFrame,
})
lifecycle.controller = controller
display.connect(controller)
// Retain the existing diagnostic API used by capture tools and the real-model E2E.
const page: ComparisonPage = Object.assign(controller, {
  buffering: () => buffering(entries),
  entries,
})
globalThis.rebuild = page
await controller.render({})
const startup = new URLSearchParams(location.search)
if (startup.has('physics')) {
  await controller.setPhysics(true)
}
if (startup.has('play')) {
  controller.play()
}
globalThis.rebuildReady = true
