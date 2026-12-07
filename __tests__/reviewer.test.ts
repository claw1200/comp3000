import { describe, expect, it, vi } from 'vitest'
import type { ChatResponse, Provider } from '../src/providers/types.js'
import { review } from '../src/review/reviewer.js'

vi.mock('@actions/core', () => ({ info: vi.fn(), warning: vi.fn() }))

function stub(...texts: (string | Partial<ChatResponse>)[]): Provider & { calls: number } {
  const p = {
    name: 'stub',
    model: 'stub-1',
    calls: 0,
    async chat(): Promise<ChatResponse> {
      const next = texts[p.calls++]
      const base: ChatResponse = { text: '', toolCalls: [], stopReason: 'end' }
      return typeof next === 'string' ? { ...base, text: next } : { ...base, ...next }
    },
  }
  return p
}

const input = { title: 'x', diff: 'diff', skipped: [] }
const valid = JSON.stringify({
  findings: [
    {
      tier: 'weakness',
      title: 'MD5 used for passwords',
      locations: [{ path: 'a.js', line: 1 }],
      reasoning: 'r',
      confidence: 'medium',
      remediation: 'use argon2',
    },
  ],
})

describe('review', () => {
  it('returns parsed findings', async () => {
    const p = stub(valid)
    expect(await review(p, input)).toHaveLength(1)
    expect(p.calls).toBe(1)
  })

  it('repairs invalid output', async () => {
    const p = stub('not json', '{"findings":[{"tier":"bogus"}]}', valid)
    expect(await review(p, input)).toHaveLength(1)
    expect(p.calls).toBe(3)
  })

  it('gives up after the repair budget', async () => {
    const p = stub('a', 'b', 'c')
    await expect(review(p, input)).rejects.toThrow(/still invalid/)
  })

  it('surfaces refusals', async () => {
    const p = stub({ stopReason: 'refusal' })
    await expect(review(p, input)).rejects.toThrow(/declined/)
  })
})
