import { readFile } from 'node:fs/promises'
import { resolveInRepo } from '../util/paths.js'
import { type Finding, type ModelFinding, fingerprint } from './schema.js'
import { demote } from './tiers.js'

export interface ValidationResult {
  kept: Finding[]
  dropped: { finding: ModelFinding; reason: string }[]
}

type FileCache = Map<string, string[] | null>

async function fileLines(workspace: string, path: string, cache: FileCache) {
  if (!cache.has(path)) {
    const abs = resolveInRepo(workspace, path)
    cache.set(
      path,
      abs ? ((await readFile(abs, 'utf8').catch(() => null))?.split('\n') ?? null) : null,
    )
  }
  return cache.get(path) ?? null
}

/** A cited snippet counts as present if it appears within a few lines of the cited line. */
function snippetNear(lines: string[], line: number, snippet: string, slack = 3): boolean {
  const needle = snippet.replace(/\s+/g, ' ').trim()
  if (!needle) return true
  const from = Math.max(0, line - 1 - slack)
  const to = Math.min(lines.length, line + slack)
  const window = lines.slice(from, to).join(' ').replace(/\s+/g, ' ')
  return window.includes(needle)
}

/**
 * Enforces the evidence rules from the plan:
 *  - every cited file:line must exist, and any quoted snippet must be there -> otherwise drop
 *  - "exploitable" needs a source->sink trace and an example input -> otherwise demote
 *  - every trace step must point at a real line -> otherwise demote
 */
export async function validateFindings(
  workspace: string,
  findings: ModelFinding[],
): Promise<ValidationResult> {
  const cache: FileCache = new Map()
  const kept: Finding[] = []
  const dropped: ValidationResult['dropped'] = []
  const seen = new Set<string>()

  for (const f of findings) {
    const notes: string[] = []
    let fabricated: string | undefined

    for (const loc of f.locations) {
      const lines = await fileLines(workspace, loc.path, cache)
      if (!lines) fabricated = `cited file ${loc.path} does not exist`
      else if (loc.line > lines.length) fabricated = `${loc.path}:${loc.line} is past end of file`
      else if (loc.snippet && !snippetNear(lines, loc.line, loc.snippet))
        fabricated = `quoted code not found at ${loc.path}:${loc.line}`
      if (fabricated) break
    }
    if (fabricated) {
      dropped.push({ finding: f, reason: fabricated })
      continue
    }

    let tier = f.tier
    for (const step of f.trace) {
      const lines = await fileLines(workspace, step.path, cache)
      if (!lines || step.line > lines.length) {
        notes.push(`trace step ${step.path}:${step.line} could not be verified`)
        tier = demote(tier)
        break
      }
    }
    if (tier === 'exploitable' && (f.trace.length < 2 || !f.exampleInput)) {
      notes.push('demoted: exploitable requires a source-to-sink trace and an example input')
      tier = demote(tier)
    }

    const fp = fingerprint(f)
    if (seen.has(fp)) continue
    seen.add(fp)

    kept.push({ ...f, tier, id: `ASR-${kept.length + 1}`, fingerprint: fp, validationNotes: notes })
  }

  return { kept, dropped }
}
