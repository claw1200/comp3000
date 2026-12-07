import type { Finding } from '../findings/schema.js'
import type { Tier } from '../findings/tiers.js'

const LEVEL: Record<Tier, 'error' | 'warning' | 'note'> = {
  exploitable: 'error',
  likely: 'error',
  weakness: 'warning',
  informational: 'note',
}

const SECURITY_SEVERITY: Record<Tier, string> = {
  exploitable: '9.0',
  likely: '7.0',
  weakness: '4.0',
  informational: '1.0',
}

/** SARIF 2.1.0 for upload to GitHub Code Scanning. */
export function toSarif(findings: Finding[], version: string) {
  const rules = new Map<string, object>()
  for (const f of findings) {
    const ruleId = ruleIdFor(f)
    if (!rules.has(ruleId)) {
      rules.set(ruleId, {
        id: ruleId,
        name: f.cwe ?? 'ai-finding',
        shortDescription: { text: f.cwe ?? 'AI security finding' },
        properties: {
          tags: ['security', ...(f.cwe ? [`external/cwe/${f.cwe.toLowerCase()}`] : [])],
          'security-severity': SECURITY_SEVERITY[f.tier],
        },
      })
    }
  }

  return {
    $schema: 'https://json.schemastore.org/sarif-2.1.0.json',
    version: '2.1.0',
    runs: [
      {
        tool: {
          driver: {
            name: 'AI Security Review',
            version,
            informationUri: 'https://github.com/marketplace/actions/ai-security-review',
            rules: [...rules.values()],
          },
        },
        results: findings.map((f) => ({
          ruleId: ruleIdFor(f),
          level: LEVEL[f.tier],
          message: { text: `${f.title}\n\n${f.reasoning}\n\nRemediation: ${f.remediation}` },
          locations: f.locations.map((l) => ({
            physicalLocation: {
              artifactLocation: { uri: l.path, uriBaseId: '%SRCROOT%' },
              region: { startLine: l.line },
            },
          })),
          codeFlows: f.trace.length
            ? [
                {
                  threadFlows: [
                    {
                      locations: f.trace.map((s) => ({
                        location: {
                          physicalLocation: {
                            artifactLocation: { uri: s.path, uriBaseId: '%SRCROOT%' },
                            region: { startLine: s.line },
                          },
                          message: { text: s.description },
                        },
                      })),
                    },
                  ],
                },
              ]
            : undefined,
          partialFingerprints: { aiSecurityReview: f.fingerprint },
          properties: { tier: f.tier, confidence: f.confidence },
        })),
      },
    ],
  }
}

function ruleIdFor(f: Finding): string {
  return f.cwe ? `ai-security/${f.cwe}` : 'ai-security/general'
}
