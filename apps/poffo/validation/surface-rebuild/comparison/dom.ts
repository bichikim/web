import {settings} from './configuration'
import {createCompositor} from './create-compositor'
import type {Entry} from './sdk'
import type {ComparisonController, Control, Display, Values, View} from './types'

function element<T extends HTMLElement>(id: string, constructor: {new (...args: never[]): T}): T {
  const found = document.getElementById(id)
  if (!(found instanceof constructor)) {
    throw Error(`Missing comparison element: ${id}`)
  }
  return found
}
interface ConnectedDisplay extends Display {
  connect(controller: ComparisonController): void
}
export const createDisplay = (
  entries: readonly Entry[],
  controls: readonly Control[],
): ConnectedDisplay => {
  const canvas = element('comparison', HTMLCanvasElement)
  const selector = element('control', HTMLSelectElement)
  const slider = element('value', HTMLInputElement)
  const label = element('value-label', HTMLOutputElement)
  const status = element('status', HTMLOutputElement)
  const physicsInput = element('physics', HTMLInputElement)
  const viewInput = element('view', HTMLSelectElement)
  const guides = element('guides', HTMLInputElement)
  const play = element('play', HTMLButtonElement)
  let view: View = 'sleeve'
  const paint = createCompositor(canvas, entries, () => guides.checked)
  const compose = (next: View) => {
    view = next
    paint(next)
  }
  function selected() {
    const control = controls.find((control) => control.target === selector.value)
    if (control === undefined) {
      throw Error(`Unknown comparison control: ${selector.value}`)
    }
    return control
  }
  function pose(values: Values, physics: boolean) {
    slider.value = String(values[selected().target])
    label.textContent = values[selected().target].toFixed(2)
    status.textContent = physics ? '물리 재생' : '정지 표면'
  }
  return {
    capture: () => canvas.toDataURL(),
    compose,
    connect(controller) {
      for (const control of controls) {
        const option = document.createElement('option')
        option.value = control.target
        option.textContent = control.parameter.name
        selector.append(option)
      }
      selector.value = 'body-x'
      const select = () => {
        const {parameter} = selected()
        Object.assign(slider, {
          max: parameter.maximum,
          min: parameter.minimum,
          step: (parameter.maximum - parameter.minimum) / settings.step,
          value: controller.state[parameter.id] ?? parameter.defaultValue,
        })
      }
      select()
      selector.addEventListener('change', select)
      slider.addEventListener('input', () => {
        controller.stop()
        controller.render({...controller.state, [selector.value]: Number(slider.value)})
      })
      element('reset', HTMLButtonElement).addEventListener('click', () => {
        controller.stop()
        controller.render({})
      })
      viewInput.addEventListener('change', () => {
        const {value} = viewInput
        if (value === 'face' || value === 'full' || value === 'sleeve') {
          controller.setView(value)
        }
      })
      guides.addEventListener('change', () => compose(view))
      physicsInput.addEventListener('change', () => {
        controller.setPhysics(physicsInput.checked)
      })
      play.addEventListener('click', controller.play)
    },
    physics: (enabled) => {
      physicsInput.checked = enabled
    },
    playing: (running) => {
      play.textContent = running ? '정지' : '연속 비교'
    },
    pose,
    view: (next) => {
      viewInput.value = next
    },
  }
}
