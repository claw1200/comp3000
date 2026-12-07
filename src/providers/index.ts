import type { Config } from '../config.js'
import { AnthropicProvider } from './anthropic.js'
import { OpenAICompatibleProvider } from './openai-compatible.js'
import type { Provider } from './types.js'

export type { Provider } from './types.js'

export function createProvider(config: Config): Provider {
  switch (config.provider) {
    case 'anthropic':
      return new AnthropicProvider({
        apiKey: config.apiKey!,
        model: config.model,
        effort: config.effort,
        baseUrl: config.baseUrl,
      })
    case 'openai':
      return new OpenAICompatibleProvider({
        name: 'openai',
        model: config.model,
        apiKey: config.apiKey,
        baseUrl: config.baseUrl,
      })
    case 'ollama':
      return new OpenAICompatibleProvider({
        name: 'ollama',
        model: config.model,
        apiKey: config.apiKey,
        baseUrl: config.baseUrl ?? 'http://localhost:11434/v1',
      })
  }
}
