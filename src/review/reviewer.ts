import * as core from '@actions/core'
import { z } from 'zod'
import { ModelOutputSchema, type ModelFinding } from '../findings/schema.js'
import type { ChatMessage, Provider } from '../providers/types.js'
import { extractJson } from './json.js'
import { SYSTEM_PROMPT, buildUserPrompt, repairPrompt } from './prompts.js'

const MAX_REPAIRS = 2

export interface ReviewInput {
  title: string
  diff: string
  skipped: string[]
}

/**
 * Phase-1 reviewer: a single structured pass over the diff with schema repair.
 *
 * TODO(pipeline): replace with Triage -> Investigate (agent loop over exploration
 * tools) -> Verify (adversarial pass) -> Merge. The Provider interface already
 * carries tool definitions and tool calls for this.
 */
export async function review(provider: Provider, input: ReviewInput): Promise<ModelFinding[]> {
  const prompt = buildUserPrompt(input)
  let messages: ChatMessage[] = [{ role: 'user', content: prompt }]

  for (let attempt = 0; attempt <= MAX_REPAIRS; attempt++) {
    const res = await provider.chat({ system: SYSTEM_PROMPT, messages })
    if (res.usage) {
      core.info(`Model usage: ${res.usage.inputTokens} in / ${res.usage.outputTokens} out`)
    }

    if (res.stopReason === 'refusal') {
      throw new Error(
        `The model (${provider.name}/${provider.model}) declined the request. ` +
          'Try another model, or review the diff for content that triggers safety filters.',
      )
    }
    if (res.stopReason === 'max_tokens') {
      core.warning('Model output hit the token limit; the response may be truncated.')
    }

    let error: string
    try {
      return ModelOutputSchema.parse(extractJson(res.text)).findings
    } catch (err) {
      error = err instanceof z.ZodError ? z.prettifyError(err) : String(err)
    }

    core.warning(`Model output failed validation (attempt ${attempt + 1}): ${error}`)
    // Retry as a fresh single-turn request rather than replaying the assistant turn:
    // providers differ in how (or whether) they accept edited multi-turn history.
    messages = [{ role: 'user', content: `${prompt}\n\n${repairPrompt(res.text, error)}` }]
  }

  throw new Error(`Model output still invalid after ${MAX_REPAIRS} repair attempts.`)
}
