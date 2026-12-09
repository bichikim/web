/** @vitest-environment node */
import {describe, expect, it} from 'vitest'
import {modelCatalog} from '../model-catalog'
import {providerConfig} from '../provider-config'
describe('modelCatalog', () => {
  it('should expose configured model choices without credentials or provider URLs', () => {
    const configuration = providerConfig({
      OPENAI_API_KEY: 'private-key',
      TO_THE_X_OPENAI_MODELS: 'first,second,first',
    })
    const catalog = modelCatalog(configuration)
    expect(catalog.providers.find((provider) => provider.id === 'openai')).toEqual({
      id: 'openai',
      models: ['first', 'second'],
      name: 'OpenAI',
    })
    expect(JSON.stringify(catalog)).not.toContain('private-key')
    expect(JSON.stringify(catalog)).not.toContain('11434')
    expect(catalog.selection?.provider).toBe('ollama')
  })
})
