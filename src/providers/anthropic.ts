import Anthropic from '@anthropic-ai/sdk'
import type { Effort } from '../config.js'
import type { ChatRequest, ChatResponse, Provider } from './types.js'

export interface AnthropicOptions {
  apiKey: string
  model: string
  effort: Effort
  baseUrl?: string
}

export class AnthropicProvider implements Provider {
  readonly name = 'anthropic'
  readonly model: string
  private readonly client: Anthropic
  private readonly effort: Effort

  constructor(opts: AnthropicOptions) {
    this.model = opts.model
    this.effort = opts.effort
    this.client = new Anthropic({ apiKey: opts.apiKey, baseURL: opts.baseUrl })
  }

  async chat(req: ChatRequest): Promise<ChatResponse> {
    // Streaming avoids HTTP timeouts on long reviews; finalMessage() collects the result.
    const stream = this.client.beta.messages.stream({
      model: this.model,
      max_tokens: req.maxTokens ?? 64000,
      system: req.system,
      messages: req.messages,
      thinking: { type: 'adaptive' },
      output_config: { effort: this.effort },
      // Security-review prompts can trip safety classifiers (cyber category).
      // "default" lets the API retry on its configured fallback model; on models
      // without fallbacks the request simply runs as normal.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      tools: req.tools?.map((t) => ({
        name: t.name,
        description: t.description,
        input_schema: { type: 'object' as const, ...t.inputSchema },
      })),
    })
    const msg = await stream.finalMessage()

    let text = ''
    const toolCalls: ChatResponse['toolCalls'] = []
    for (const block of msg.content) {
      if (block.type === 'text') text += block.text
      else if (block.type === 'tool_use')
        toolCalls.push({ id: block.id, name: block.name, input: block.input })
    }

    const stopReason: ChatResponse['stopReason'] =
      msg.stop_reason === 'end_turn'
        ? 'end'
        : msg.stop_reason === 'max_tokens'
          ? 'max_tokens'
          : msg.stop_reason === 'tool_use'
            ? 'tool_use'
            : msg.stop_reason === 'refusal'
              ? 'refusal'
              : 'other'

    return {
      text,
      toolCalls,
      stopReason,
      usage: { inputTokens: msg.usage.input_tokens, outputTokens: msg.usage.output_tokens },
    }
  }
}
