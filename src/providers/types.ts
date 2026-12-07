/**
 * The single seam between the harness and any model. Harness logic must only
 * depend on these types, never on a vendor SDK.
 */

export interface ChatMessage {
  role: 'user' | 'assistant'
  content: string
}

/**
 * Tool definition for the exploration phase (read_file, grep, list_dir, ...).
 * Not used by the Phase-1 single-pass reviewer yet; adapters already pass it through.
 */
export interface ToolDefinition {
  name: string
  description: string
  inputSchema: Record<string, unknown>
}

export interface ToolCall {
  id: string
  name: string
  input: unknown
}

export interface ChatRequest {
  system: string
  messages: ChatMessage[]
  tools?: ToolDefinition[]
  maxTokens?: number
}

export interface ChatResponse {
  text: string
  toolCalls: ToolCall[]
  stopReason: 'end' | 'max_tokens' | 'tool_use' | 'refusal' | 'other'
  usage?: { inputTokens: number; outputTokens: number }
}

export interface Provider {
  readonly name: string
  readonly model: string
  chat(request: ChatRequest): Promise<ChatResponse>
}
