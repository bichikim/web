import {expect, it} from 'vitest'
import {createMothershipCamera, transitionMothershipCamera} from '../mothership-camera'

const options = {aspect: 2, pitch: 0.27, section: 1, yaw: -0.67} as const

it('should rotate towards the section before narrowing the camera depth', () => {
  const camera = createMothershipCamera(3)
  const orbit = camera.target({...options, view: 'orbit'})
  const cutaway = camera.target({...options, view: 'section'})
  const halfway = transitionMothershipCamera(orbit, cutaway, 0.5)
  expect(halfway.yaw).toBeLessThan(orbit.yaw)
  expect(halfway.yaw).toBeGreaterThan(cutaway.yaw)
  expect(halfway.perspective).toBeCloseTo(0.5)
  expect(halfway.slice).toBe(0)
  expect(transitionMothershipCamera(orbit, cutaway, 1)).toEqual(cutaway)
})

it('should reveal the hull early when leaving a section', () => {
  const camera = createMothershipCamera(3)
  const cutaway = camera.target({...options, view: 'section'})
  const orbit = camera.target({...options, view: 'orbit'})
  expect(transitionMothershipCamera(cutaway, orbit, 0.4).slice).toBe(0)
})

it('should keep the cutaway angle and clipping depth between section targets', () => {
  const camera = createMothershipCamera(3)
  const cutaway = camera.target({...options, view: 'section'})
  const next = camera.target({...options, section: 2, view: 'section'})
  const traveling = transitionMothershipCamera(cutaway, next, 0.5)
  expect(traveling).toEqual({...cutaway, target: (cutaway.target + next.target) / 2})
})
