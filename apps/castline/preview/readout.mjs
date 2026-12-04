/* eslint-disable no-magic-numbers -- Projected positions are converted to CSS percentages. */
import * as THREE from 'three'
import {slotNames, slotPosition} from './layout.mjs'

function groundLabels() {
  const layer = document.querySelector('#ground-labels')
  const template = document.querySelector('#ground-label')
  const view = new THREE.Vector3()
  return slotNames.map((slot) => {
    const label = template.content.firstElementChild.cloneNode(true)
    const [x, z] = slotPosition('opponent', slot)
    const base = new THREE.Vector3(x, 0.07, z + 0.27)
    layer.append(label)
    return (cell, camera) => {
      view.copy(base).project(camera)
      label.hidden = !cell || Math.abs(view.x) > 0.94 || Math.abs(view.y) > 0.92
      if (label.hidden) {
        return
      }
      label.style.setProperty('--tile-x', `${(view.x * 0.5 + 0.5) * 100}%`)
      label.style.setProperty('--tile-y', `${(0.5 - view.y * 0.5) * 100}%`)
      label.dataset.ground = cell.type
      label.textContent = `${cell.turns}턴`
    }
  })
}

export function createReadout() {
  const phase = document.querySelector('#phase')
  const outcome = document.querySelector('#outcome')
  const labels = groundLabels()
  return (scenario, time, cells, camera) => {
    const beat = scenario.beats.findLast(([start]) => time >= start)
    const [, title, detail] = beat ?? [0, '대기', '시전 재생으로 이펙트를 확인합니다.']
    if (phase.textContent !== title) {
      phase.textContent = title
    }
    if (outcome.textContent !== detail) {
      outcome.textContent = detail
    }
    labels.forEach((render, index) =>
      render(
        cells.find(({slot}) => slot === slotNames[index]),
        camera,
      ),
    )
  }
}
