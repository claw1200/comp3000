import OpenAI from 'openai'
import type { ChatRequest, ChatResponse, Provider } from './types.js'

export interface OpenAICompatibleOptions {
  name: string
  model: string
  apiKey?: string
  baseUrl?: string
}

/**
 * Works with OpenAI and any server exposing the OpenAI Chat Completions API:
 * Ollama (/v1), vLLM, LM Studio, llama.cpp server, LiteLLM, etc.
 *
 * TODO(provider-layer): text-based tool-call parsing fallback for local models
 * without native tool calling.
 */
export class OpenAICompatibleProvider implements Provider {
  readonly name: string
  readonly model: string
  private readonly client: OpenAI

  constructor(opts: OpenAICompatibleOptions) {
    this.name = opts.name
    this.model = opts.model
    this.client = new OpenAI({
      // Local servers ignore the key, but the SDK requires a non-empty value.
      apiKey: opts.apiKey ?? 'not-needed',
      baseURL: opts.baseUrl,
      timeout: 15 * 60 * 1000,
    })
  }

  async chat(req: ChatRequest): Promise<ChatResponse> {
    const res = await this.client.chat.completions.create({
      model: this.model,
      max_completion_tokens: req.maxTokens ?? 16000,
      messages: [{ role: 'system', content: req.system }, ...req.messages],
      tools: req.tools?.map((t) => ({
        type: 'function' as const,
        function: { name: t.name, description: t.description, parameters: t.inputSchema },
      })),
    })

    // Some hosts answer 200 with a non-JSON body (e.g. a retired endpoint's "OK" stub).
    if (!Array.isArray(res?.choices) || res.choices.length === 0) {
      throw new Error(
        `${this.name}: response has no choices; is base-url an OpenAI-compatible endpoint? ` +
          `Got: ${JSON.stringify(res).slice(0, 200)}`,
      )
    }
    const choice = res.choices[0]
    const toolCalls: ChatResponse['toolCalls'] = []
    for (const call of choice?.message.tool_calls ?? []) {
      if (call.type !== 'function') continue
      let input: unknown
      try {
        input = JSON.parse(call.function.arguments)
      } catch {
        input = call.function.arguments
      }
      toolCalls.push({ id: call.id, name: call.function.name, input })
    }

    const finish = choice?.finish_reason
    return {
      text: choice?.message.content ?? '',
      toolCalls,
      stopReason:
        finish === 'stop'
          ? 'end'
          : finish === 'length'
            ? 'max_tokens'
            : finish === 'tool_calls'
              ? 'tool_use'
              : finish === 'content_filter'
                ? 'refusal'
                : 'other',
      usage: res.usage
        ? { inputTokens: res.usage.prompt_tokens, outputTokens: res.usage.completion_tokens }
        : undefined,
    }
  }
}
