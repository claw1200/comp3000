import type { Finding } from '../findings/schema.js'
import { TIERS, TIER_LABELS } from '../findings/tiers.js'
import { sanitizeInline, sanitizeMarkdown } from '../util/sanitize.js'

export interface SummaryInput {
  findings: Finding[]
  droppedCount: number
  skipped: { path: string; reason: string }[]
  provider: string
  model: string
}

export function renderSummary(input: SummaryInput): string {
  const { findings } = input
  const out: string[] = ['## AI Security Review', '']

  if (findings.length === 0) {
    out.push('No security findings in the reviewed changes.')
  } else {
    out.push('| Tier | Count |', '|---|---|')
    for (const tier of TIERS) {
      const n = findings.filter((f) => f.tier === tier).length
      if (n) out.push(`| ${TIER_LABELS[tier]} | ${n} |`)
    }
    out.push('')

    for (const tier of TIERS) {
      const group = findings.filter((f) => f.tier === tier)
      if (!group.length) continue
      out.push(`### ${TIER_LABELS[tier]}`, '')
      for (const f of group) out.push(renderFinding(f), '')
    }
  }

  const footer: string[] = []
  if (input.droppedCount)
    footer.push(
      `${input.droppedCount} finding(s) dropped because their citations did not match the code.`,
    )
  if (input.skipped.length)
    footer.push(
      `${input.skipped.length} file(s) not reviewed (excluded, deleted or over the size budget).`,
    )
  footer.push(
    `Model: \`${sanitizeInline(input.provider)}/${sanitizeInline(input.model)}\`. AI findings can be wrong; verify before acting.`,
  )

  out.push('---', ...footer.map((l) => `<sub>${l}</sub>  `))
  return out.join('\n')
}

function renderFinding(f: Finding): string {
  const loc = f.locations[0]
  const cwe = f.cwe ? ` (${sanitizeInline(f.cwe)})` : ''
  const lines = [
    `<details><summary><b>${f.id}</b>: ${sanitizeMarkdown(f.title, 200)}${cwe}, <code>${sanitizeInline(loc.path)}:${loc.line}</code></summary>`,
    '',
    `**Confidence:** ${f.confidence}`,
    '',
    sanitizeMarkdown(f.reasoning),
  ]
  if (f.trace.length) {
    lines.push('', '**Trace:**')
    f.trace.forEach((s, i) =>
      lines.push(
        `${i + 1}. \`${sanitizeInline(s.path)}:${s.line}\`: ${sanitizeMarkdown(s.description, 300)}`,
      ),
    )
  }
  if (f.exampleInput) lines.push('', `**Example input:** \`${sanitizeInline(f.exampleInput)}\``)
  lines.push('', `**Remediation:** ${sanitizeMarkdown(f.remediation, 1000)}`)
  if (f.validationNotes.length)
    lines.push(
      '',
      `<sub>Validator: ${f.validationNotes.map((n) => sanitizeMarkdown(n, 200)).join('; ')}</sub>`,
    )
  lines.push('', '</details>')
  return lines.join('\n')
}
