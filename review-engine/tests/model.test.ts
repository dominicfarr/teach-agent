import { describe, it, expect } from 'vitest'
import { resolveModelConfig } from '../src/model.js'

describe('resolveModelConfig', () => {
  it('defaults to ollama/llama3.1/localhost when env is empty', () => {
    expect(resolveModelConfig({})).toEqual({
      provider: 'ollama',
      model: 'llama3.1',
      baseURL: 'http://localhost:11434',
    })
  })

  it('respects TEACH_REVIEW_MODEL and OLLAMA_BASE_URL overrides', () => {
    expect(resolveModelConfig({
      TEACH_REVIEW_MODEL: 'qwen2.5',
      OLLAMA_BASE_URL: 'http://localhost:9999',
    })).toEqual({
      provider: 'ollama',
      model: 'qwen2.5',
      baseURL: 'http://localhost:9999',
    })
  })

  it('switches to anthropic when TEACH_REVIEW_PROVIDER is set', () => {
    expect(resolveModelConfig({
      TEACH_REVIEW_PROVIDER: 'anthropic',
      TEACH_REVIEW_MODEL: 'claude-sonnet-5-5',
    })).toEqual({
      provider: 'anthropic',
      model: 'claude-sonnet-5-5',
    })
  })

  it('accepts an explicit "ollama" provider value', () => {
    expect(resolveModelConfig({ TEACH_REVIEW_PROVIDER: 'ollama' })).toEqual({
      provider: 'ollama',
      model: 'llama3.1',
      baseURL: 'http://localhost:11434',
    })
  })

  it('throws a clear error for an unrecognized provider instead of silently falling back', () => {
    expect(() => resolveModelConfig({ TEACH_REVIEW_PROVIDER: 'Anthropic' }))
      .toThrow(/Invalid TEACH_REVIEW_PROVIDER.*'Anthropic'.*'ollama'.*'anthropic'/s)
  })
})
