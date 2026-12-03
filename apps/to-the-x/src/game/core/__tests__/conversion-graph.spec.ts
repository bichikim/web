import {describe, expect, it} from 'vitest'
import {conversionGraph} from '../conversion-graph'
import {RESOURCES} from '../resources'
describe('conversionGraph', () => {
  it('should include upstream ores without inventing a reverse metal conversion', () => {
    const graph = conversionGraph('alloy')
    expect(graph).toContain('node_metal_ore --> node_metal')
    expect(graph).toContain('node_metal --> node_alloy')
    expect(graph).not.toContain('node_alloy --> node_metal')
    expect(graph).toContain('href "metal-ore.md"')
    expect(RESOURCES.rare.enabled).toBe(false)
  })
  it('should link professions without turning a job back into ordinary population', () => {
    const graph = conversionGraph('population')
    expect(graph).toContain('node_population --> node_worker')
    expect(graph).not.toContain('node_builder')
    expect(graph).toContain('node_crew --> node_worker')
    expect(graph).toContain('node_worker --> node_crew')
    expect(graph).not.toContain('node_worker --> node_population')
  })
})
