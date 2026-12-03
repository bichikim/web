/** @vitest-environment node */
import {describe, expect, it} from 'vitest'
import {providerConfig} from '../provider-config'
describe('providerConfig', () => {
  it('should keep local defaults without borrowing unrelated cloud credentials', () => {
    const configuration = providerConfig({OPENROUTER_API_KEY: 'pomo-key'})
    expect(configuration.entries).toHaveLength(1)
    expect(configuration.entries[0]).toMatchObject({
      kind: 'ollama',
      url: 'http://127.0.0.1:11434/api/chat',
    })
    expect(configuration.selection?.provider).toBe('ollama')
  })
  it('should include cloud providers only with a key and registered models', () => {
    const configuration = providerConfig({
      TO_THE_X_LLM_MODEL: 'chosen-model',
      TO_THE_X_LLM_PROVIDER: 'openrouter',
      TO_THE_X_OPENROUTER_API_KEY: 'key',
    })
    expect(configuration.entries).toContainEqual({
      apiKey: 'key',
      kind: 'openrouter',
      model: 'chosen-model',
    })
    expect(configuration.selection).toEqual({model: 'chosen-model', provider: 'openrouter'})
    expect(providerConfig({TO_THE_X_LLM_PROVIDER: 'unknown'}).selection).toBeNull()
  })
  it('should register OpenAI defaults with the canonical key and prefer an app key when supplied', () => {
    const configuration = providerConfig({
      OPENAI_API_KEY: 'canonical',
      TO_THE_X_OPENAI_API_KEY: 'app-key',
    })
    expect(
      configuration.entries.filter((entry) => entry.kind === 'openai').map((entry) => entry.model),
    ).toEqual(['gpt-6-luna', 'gpt-6.1-sol', 'gpt-6-astra'])
    expect(configuration.entries.find((entry) => entry.kind === 'openai')).toMatchObject({
      apiKey: 'app-key',
    })
  })
  it('should disable the canonical OpenAI key when the app key is explicitly empty', () => {
    const configuration = providerConfig({OPENAI_API_KEY: 'canonical', TO_THE_X_OPENAI_API_KEY: ''})
    expect(configuration.entries.some((entry) => entry.kind === 'openai')).toBe(false)
  })
  it('should reject embedded credentials and nonlocal plaintext provider URLs', () => {
    expect(providerConfig({TO_THE_X_OLLAMA_URL: 'http://remote.example'}).entries).toEqual([])
    expect(
      providerConfig({TO_THE_X_OLLAMA_URL: 'https://secret:password@example.com'}).entries,
    ).toEqual([])
  })
  it('should preserve registered order, remove duplicates and reject invalid model identifiers', () => {
    const configuration = providerConfig({
      OPENAI_API_KEY: 'key',
      TO_THE_X_OPENAI_MODELS: ' second ,first,second,invalid model,',
    })
    expect(
      configuration.entries.filter((entry) => entry.kind === 'openai').map((entry) => entry.model),
    ).toEqual(['second', 'first'])
  })
})
