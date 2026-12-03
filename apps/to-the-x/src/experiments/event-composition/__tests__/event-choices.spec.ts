import {describe, expect, it} from 'vitest'
import {eventChoices} from '../event-choices'
import {PLACES, PRESETS, TRIGGERS} from '../catalog'
import {composeEvent} from '../compose'
import {randomDraft} from '../random-draft'
describe('eventChoices', () => {
  it('should exclude facility operation in a gas giant and exploration inside a mothership', () => {
    expect(eventChoices({place: 'gas-giant'}).triggers.map((entry) => entry.id)).toEqual([
      'exploration',
    ])
    expect(eventChoices({place: 'mothership'}).triggers.map((entry) => entry.id)).toEqual([
      'operation',
    ])
  })
  it('should repair dependent choices while retaining a task that remains valid', () => {
    const choices = eventChoices({
      place: 'mothership',
      preset: 'testimony',
      task: 'repair',
      trigger: 'exploration',
    })
    expect(choices.selection.trigger).toBe('operation')
    expect(choices.selection.preset).not.toBe('testimony')
    expect(choices.selection.task).toBe('repair')
  })
  it.each(PLACES)('should offer only complete compatible combinations in $name', (place) => {
    const choices = eventChoices({place: place.id})
    for (const trigger of choices.triggers) {
      const presets = eventChoices({place: place.id, trigger: trigger.id}).presets
      expect(presets.length).toBeGreaterThan(0)
      for (const preset of presets) {
        const tasks = eventChoices({place: place.id, preset: preset.id, trigger: trigger.id}).tasks
        expect(tasks.length).toBeGreaterThan(0)
        for (const task of tasks) {
          expect(
            composeEvent({
              ...randomDraft(731),
              deadline: null,
              place: place.id,
              preset: preset.id,
              task: task.id,
              trigger: trigger.id,
            }).ok,
          ).toBe(true)
        }
      }
    }
  })
  it('should make every authored preset reachable with at least one trigger and place', () => {
    const reachable = new Set(
      PLACES.flatMap((place) =>
        TRIGGERS.flatMap((trigger) => {
          const choices = eventChoices({place: place.id, trigger: trigger.id})
          return choices.selection.trigger === trigger.id
            ? choices.presets.map((entry) => entry.id)
            : []
        }),
      ),
    )
    expect([...reachable].sort()).toEqual(PRESETS.map((entry) => entry.id).sort())
  })
})
