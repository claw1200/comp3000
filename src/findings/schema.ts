import { createHash } from 'node:crypto'
import { z } from 'zod'
import { TIERS } from './tiers.js'

export const LocationSchema = z.object({
  path: z.string().min(1),
  line: z.number().int().positive(),
  /** Exact code the model claims is on that line; checked against the file. */
  snippet: z.string().optional(),
})

export const TraceStepSchema = z.object({
  path: z.string().min(1),
  line: z.number().int().positive(),
  description: z.string(),
})

export const FindingSchema = z.object({
  tier: z.enum(TIERS),
  cwe: z
    .string()
    .regex(/^CWE-\d+$/)
    .optional(),
  title: z.string().min(1).max(200),
  locations: z.array(LocationSchema).min(1),
  /** Source -> sink steps. Required for the "exploitable" tier. */
  trace: z.array(TraceStepSchema).default([]),
  reasoning: z.string(),
  exampleInput: z.string().optional(),
  confidence: z.enum(['low', 'medium', 'high']),
  remediation: z.string(),
})

export const ModelOutputSchema = z.object({
  findings: z.array(FindingSchema),
})

export type Location = z.infer<typeof LocationSchema>
export type ModelFinding = z.infer<typeof FindingSchema>

export interface Finding extends ModelFinding {
  id: string
  fingerprint: string
  /** Notes the validator added, such as why a finding was demoted. */
  validationNotes: string[]
}

/** Stable across pushes: rule + sink location + normalised code. */
export function fingerprint(f: ModelFinding): string {
  const sink = f.locations[0]
  const normalised = (sink.snippet ?? '').replace(/\s+/g, ' ').trim()
  return createHash('sha256')
    .update([f.cwe ?? f.title.toLowerCase(), sink.path, normalised].join('\u0000'))
    .digest('hex')
    .slice(0, 16)
}

/** JSON Schema shown to the model in the prompt. Kept hand-written so it stays readable. */
export const FINDINGS_JSON_SCHEMA = {
  type: 'object',
  required: ['findings'],
  properties: {
    findings: {
      type: 'array',
      items: {
        type: 'object',
        required: ['tier', 'title', 'locations', 'reasoning', 'confidence', 'remediation'],
        properties: {
          tier: { enum: [...TIERS] },
          cwe: { type: 'string', pattern: '^CWE-\\d+$' },
          title: { type: 'string' },
          locations: {
            type: 'array',
            items: {
              type: 'object',
              required: ['path', 'line'],
              properties: {
                path: { type: 'string' },
                line: { type: 'integer' },
                snippet: { type: 'string' },
              },
            },
          },
          trace: {
            type: 'array',
            items: {
              type: 'object',
              required: ['path', 'line', 'description'],
              properties: {
                path: { type: 'string' },
                line: { type: 'integer' },
                description: { type: 'string' },
              },
            },
          },
          reasoning: { type: 'string' },
          exampleInput: { type: 'string' },
          confidence: { enum: ['low', 'medium', 'high'] },
          remediation: { type: 'string' },
        },
      },
    },
  },
} as const
