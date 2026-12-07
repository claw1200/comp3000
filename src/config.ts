import * as core from '@actions/core'
import { TIERS, type Tier } from './findings/tiers.js'

export type ProviderName = 'anthropic' | 'openai' | 'ollama'
export type Effort = 'low' | 'medium' | 'high' | 'xhigh' | 'max'

export interface Config {
  provider: ProviderName
  model: string
  apiKey?: string
  baseUrl?: string
  effort: Effort
  githubToken: string
  failOnTier: Tier | 'none'
  postComment: boolean
  sarifFile?: string
  maxDiffBytes: number
  exclude: string[]
  workspace: string
}

const DEFAULT_MODELS: Record<ProviderName, string> = {
  anthropic: 'claude-opus-5-5',
  openai: 'gpt-5',
  ollama: 'qwen3-coder',
}

const EFFORTS: readonly Effort[] = ['low', 'medium', 'high', 'xhigh', 'max']

function oneOf<T extends string>(name: string, value: string, allowed: readonly T[]): T {
  if ((allowed as readonly string[]).includes(value)) return value as T
  throw new Error(`Input "${name}" must be one of: ${allowed.join(', ')} (got "${value}")`)
}

export function loadConfig(): Config {
  const provider = oneOf('provider', core.getInput('provider') || 'anthropic', [
    'anthropic',
    'openai',
    'ollama',
  ] as const)

  const apiKey = core.getInput('api-key') || undefined
  if (apiKey) core.setSecret(apiKey)
  if (!apiKey && provider !== 'ollama') {
    throw new Error(`Input "api-key" is required for provider "${provider}".`)
  }

  const maxDiffBytes = Number(core.getInput('max-diff-bytes') || '200000')
  if (!Number.isFinite(maxDiffBytes) || maxDiffBytes <= 0) {
    throw new Error('Input "max-diff-bytes" must be a positive number.')
  }

  return {
    provider,
    model: core.getInput('model') || DEFAULT_MODELS[provider],
    apiKey,
    baseUrl: core.getInput('base-url') || undefined,
    effort: oneOf('effort', core.getInput('effort') || 'high', EFFORTS),
    githubToken: core.getInput('github-token', { required: true }),
    failOnTier: oneOf('fail-on-tier', core.getInput('fail-on-tier') || 'exploitable', [
      ...TIERS,
      'none',
    ] as const),
    postComment: core.getBooleanInput('post-comment'),
    sarifFile: core.getInput('sarif-file') || undefined,
    maxDiffBytes,
    exclude: core
      .getInput('exclude')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    workspace: process.env.GITHUB_WORKSPACE ?? process.cwd(),
  }
}
