import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import { createAnthropic } from '@ai-sdk/anthropic'
import type { LanguageModel } from 'ai'

export type ModelConfig =
  | { provider: 'ollama'; model: string; baseURL: string }
  | { provider: 'anthropic'; model: string }

export function resolveModelConfig(env: Record<string, string | undefined>): ModelConfig {
  const rawProvider = env.TEACH_REVIEW_PROVIDER
  if (rawProvider && rawProvider !== 'ollama' && rawProvider !== 'anthropic') {
    throw new Error(
      `Invalid TEACH_REVIEW_PROVIDER: '${rawProvider}'. Expected 'ollama' or 'anthropic'.`,
    )
  }
  const provider = rawProvider === 'anthropic' ? 'anthropic' : 'ollama'

  if (provider === 'anthropic') {
    return {
      provider: 'anthropic',
      model: env.TEACH_REVIEW_MODEL ?? 'claude-sonnet-5-5',
    }
  }

  return {
    provider: 'ollama',
    model: env.TEACH_REVIEW_MODEL ?? 'llama3.1',
    baseURL: env.OLLAMA_BASE_URL ?? 'http://localhost:11434',
  }
}

export function createModel(config: ModelConfig): LanguageModel {
  if (config.provider === 'anthropic') {
    const anthropic = createAnthropic({ apiKey: process.env.ANTHROPIC_API_KEY })
    return anthropic.languageModel(config.model)
  }

  const ollama = createOpenAICompatible({ name: 'ollama', baseURL: `${config.baseURL}/v1` })
  return ollama.chatModel(config.model)
}
