/**
 * Evidence-based tiers, most severe first. The harness decides the final tier
 * from the evidence a finding carries (see validate.ts), not from the model's label.
 */
export const TIERS = ['exploitable', 'likely', 'weakness', 'informational'] as const
export type Tier = (typeof TIERS)[number]

export const TIER_LABELS: Record<Tier, string> = {
  exploitable: 'Exploitable',
  likely: 'Likely risk',
  weakness: 'Weakness / hardening',
  informational: 'Informational',
}

/** Lower number = more severe. */
export function tierRank(tier: Tier): number {
  return TIERS.indexOf(tier)
}

export function atLeast(tier: Tier, threshold: Tier): boolean {
  return tierRank(tier) <= tierRank(threshold)
}

export function demote(tier: Tier): Tier {
  return TIERS[Math.min(tierRank(tier) + 1, TIERS.length - 1)]
}
